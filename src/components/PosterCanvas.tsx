import React, { useState, useRef, useEffect } from 'react';
import { FrameSlot, PosterSettings, TemplateId, TextConfig } from '../types';
import { PHOTO_FILTERS } from '../data/constants';
import { Upload, Sliders, Plus, Sparkles } from 'lucide-react';

interface PosterCanvasProps {
  templateId: TemplateId;
  slots: FrameSlot[];
  textConfig: TextConfig;
  posterSettings: PosterSettings;
  activeSlotIndex: number | null;
  onSelectSlot: (index: number | null) => void;
  onSlotImageChange: (index: number, imageUri: string) => void;
  onUpdateSlot?: (updated: FrameSlot) => void;
  onOpenCropModal: (slot: FrameSlot, index: number) => void;
  onOpenAIBackground?: (slotIndex: number) => void;
  posterRef: React.RefObject<HTMLDivElement | null>;
  isExporting?: boolean;
}

export const PosterCanvas: React.FC<PosterCanvasProps> = ({
  templateId,
  slots,
  textConfig,
  posterSettings,
  activeSlotIndex,
  onSelectSlot,
  onSlotImageChange,
  onUpdateSlot,
  onOpenCropModal,
  onOpenAIBackground,
  posterRef,
  isExporting = false,
}) => {
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [panningIndex, setPanningIndex] = useState<number | null>(null);

  const slotsRef = useRef(slots);
  slotsRef.current = slots;

  const onUpdateSlotRef = useRef(onUpdateSlot);
  onUpdateSlotRef.current = onUpdateSlot;

  const onSelectSlotRef = useRef(onSelectSlot);
  onSelectSlotRef.current = onSelectSlot;

  // --- Responsive Scaling Logic ---
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const baseWidth = posterSettings.aspectRatio === '3:2' ? 820 : posterSettings.aspectRatio === '80:180' ? 520 : 560;
  
  const getBaseHeight = (ratioStr: string, w: number) => {
    const parts = ratioStr.split(':');
    const wRatio = parseInt(parts[0]);
    const hRatio = parseInt(parts[1]);
    return (w * hRatio) / wRatio;
  };
  const baseHeight = getBaseHeight(posterSettings.aspectRatio, baseWidth);

  useEffect(() => {
    if (!wrapperRef.current) return;

    const updateScale = () => {
      if (!wrapperRef.current) return;
      const availableWidth = Math.max(260, Math.floor(wrapperRef.current.clientWidth) - 16);
      // Reserve ~124px for top Navbar, workspace padding, and bottom helper caption so the entire poster fits on screen without vertical scrolling
      const availableHeight = Math.max(360, Math.floor(window.innerHeight - 124));

      const widthScale = availableWidth / baseWidth;
      const heightScale = availableHeight / baseHeight;

      const newScale = Math.min(widthScale, heightScale, 2.2);
      setScale(newScale);
    };

    updateScale();

    const observer = new ResizeObserver(() => {
      updateScale();
    });

    observer.observe(wrapperRef.current);
    window.addEventListener('resize', updateScale);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, [baseWidth, baseHeight]);
  // --------------------------------

  const panRef = useRef<{
    slotIndex: number;
    startX: number;
    startY: number;
    initialOffsetX: number;
    initialOffsetY: number;
    containerWidth: number;
    containerHeight: number;
    hasMoved: boolean;
  } | null>(null);

  // Global listener for smooth real-time drag/pan across canvas
  useEffect(() => {
    const handleGlobalPointerMove = (e: PointerEvent) => {
      if (!panRef.current) return;
      const {
        slotIndex,
        startX,
        startY,
        initialOffsetX,
        initialOffsetY,
        containerWidth,
        containerHeight,
      } = panRef.current;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (Math.hypot(dx, dy) > 2) {
        panRef.current.hasMoved = true;
      }

      if (!panRef.current.hasMoved) return;

      const currentSlot = slotsRef.current[slotIndex];
      if (!currentSlot || !onUpdateSlotRef.current) return;

      // Dragging down (dy > 0) pulls the photo down -> reveals the top area of the photo (posY decreases towards 0%)
      // Dragging up (dy < 0) pushes the photo up -> reveals the bottom area of the photo (posY increases towards 100%)
      // Dragging right (dx > 0) pulls the photo right -> reveals the left area (posX decreases towards 0%)
      // Dragging left (dx < 0) pushes the photo left -> reveals the right area (posX increases towards 100%)
      const deltaPctX = -(dx / Math.max(containerWidth, 50)) * 100;
      const deltaPctY = -(dy / Math.max(containerHeight, 50)) * 100;

      const newOffsetX = Math.max(-50, Math.min(50, Math.round(initialOffsetX + deltaPctX)));
      const newOffsetY = Math.max(-50, Math.min(50, Math.round(initialOffsetY + deltaPctY)));

      onUpdateSlotRef.current({
        ...currentSlot,
        offsetX: newOffsetX,
        offsetY: newOffsetY,
      });
    };

    const handleGlobalPointerUp = () => {
      if (!panRef.current) return;
      const { slotIndex, hasMoved } = panRef.current;

      panRef.current = null;
      setPanningIndex(null);

      // If user merely clicked without dragging, select slot
      if (!hasMoved) {
        onSelectSlotRef.current(slotIndex);
      }
    };

    const handleGlobalPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Clicking anywhere outside a photo slot unselects the active frame
      if (!target.closest('[data-slot-frame="true"]')) {
        onSelectSlotRef.current(null);
      }
    };

    window.addEventListener('pointerdown', handleGlobalPointerDown);
    window.addEventListener('pointermove', handleGlobalPointerMove);
    window.addEventListener('pointerup', handleGlobalPointerUp);
    window.addEventListener('pointercancel', handleGlobalPointerUp);

    return () => {
      window.removeEventListener('pointerdown', handleGlobalPointerDown);
      window.removeEventListener('pointermove', handleGlobalPointerMove);
      window.removeEventListener('pointerup', handleGlobalPointerUp);
      window.removeEventListener('pointercancel', handleGlobalPointerUp);
    };
  }, []);

  const getFilterStyle = (filterId: string) => {
    const f = PHOTO_FILTERS.find((item) => item.id === filterId);
    return f ? f.css : 'none';
  };

  const handleSingleFileInput = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          onSlotImageChange(index, event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Drop files from computer directly onto slot
  const handleDropOnSlot = (targetIndex: number, e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOverIndex(null);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (event) => {
          if (event.target?.result) {
            onSlotImageChange(targetIndex, event.target.result as string);
          }
        };
        reader.readAsDataURL(file);
      }
    }
  };

  // Start dragging image inside slot
  const handleSlotPointerDown = (index: number, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return; // Only primary mouse button or touch
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('label') || target.closest('input')) {
      return;
    }

    const slot = slots[index];
    if (!slot || !slot.imageUri) return;

    const rect = e.currentTarget.getBoundingClientRect();
    panRef.current = {
      slotIndex: index,
      startX: e.clientX,
      startY: e.clientY,
      initialOffsetX: slot.offsetX || 0,
      initialOffsetY: slot.offsetY || 0,
      containerWidth: rect.width || 200,
      containerHeight: rect.height || 200,
      hasMoved: false,
    };
    setPanningIndex(index);
  };

  const renderSlot = (index: number, className: string = '') => {
    const slot = slots[index] || {
      id: `slot-${index}`,
      imageUri: null,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      filter: 'none',
    };

    const isFilled = Boolean(slot.imageUri);
    const filterCss = getFilterStyle(slot.filter);
    const isDragOver = dragOverIndex === index;
    const isPanningThis = panningIndex === index;

    // Convert -50..50 offset to 0%..100% objectPosition
    const posX = Math.max(0, Math.min(100, 50 + (slot.offsetX || 0)));
    const posY = Math.max(0, Math.min(100, 50 + (slot.offsetY || 0)));

    return (
      <div
        key={slot.id || index}
        data-slot-frame="true"
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (dragOverIndex !== index) setDragOverIndex(index);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setDragOverIndex(null);
        }}
        onDrop={(e) => handleDropOnSlot(index, e)}
        onPointerDown={(e) => handleSlotPointerDown(index, e)}
        className={`relative group overflow-hidden select-none ${
          !isExporting && activeSlotIndex === index ? 'ring-2 ring-sky-500 ring-offset-1 z-10' : ''
        } ${!isExporting && isPanningThis ? 'cursor-grabbing ring-2 ring-sky-400' : isFilled ? 'cursor-grab' : 'cursor-pointer'} ${className}`}
        style={{
          borderRadius: className.includes('rounded-t-full')
            ? '9999px 9999px 0 0'
            : `${posterSettings.cornerRadius}px`,
          backgroundColor: '#f5f5f4',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <input
          type="file"
          accept="image/*"
          id={`file-input-${index}`}
          className="hidden"
          onChange={(e) => handleSingleFileInput(index, e)}
        />

        {/* Drag Over Visual Indicator for Desktop Files */}
        {!isExporting && isDragOver && (
          <div data-no-export="true" className="no-export absolute inset-0 z-40 bg-sky-500/25 border-2 border-dashed border-sky-500 rounded-lg flex flex-col items-center justify-center gap-1.5 p-2 backdrop-blur-2xs animate-in fade-in duration-150 pointer-events-none">
            <div className="w-9 h-9 rounded-full bg-white text-sky-600 flex items-center justify-center shadow-md animate-bounce">
              <Upload className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold text-white bg-sky-600 px-2.5 py-0.5 rounded-full shadow-xs">
              Thả ảnh vào khung #{index + 1}
            </span>
          </div>
        )}

        {isFilled ? (
          <div className="w-full h-full relative overflow-hidden pointer-events-none">
            <img
              src={slot.imageUri!}
              alt={`Frame ${index + 1}`}
              draggable={false}
              className="w-full h-full object-cover transition-transform duration-75 pointer-events-none select-none"
              style={{
                objectPosition: `${posX}% ${posY}%`,
                transform: `scale(${Math.max(1, slot.zoom || 1)}) rotate(${slot.rotation || 0}deg)`,
                transformOrigin: `${posX}% ${posY}%`,
                filter: filterCss,
              }}
            />

            {/* Quick Actions (top right) - Sửa & Đổi (Completely hidden during export) */}
            {!isExporting && (
              <div
                data-no-export="true"
                className={`no-export absolute top-2 right-2 flex items-center gap-1.5 transition-opacity duration-150 pointer-events-auto ${
                  activeSlotIndex === index ? 'opacity-100' : 'opacity-0 lg:group-hover:opacity-100'
                }`}
              >
                <button
                  type="button"
                  data-no-export="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenCropModal(slot, index);
                  }}
                  className="no-export flex items-center gap-1 bg-white/95 hover:bg-white text-stone-900 text-[11px] font-semibold px-2 py-1.5 rounded-lg shadow-md transition scale-95 hover:scale-100 cursor-pointer backdrop-blur-xs"
                  title="Chỉnh sửa thu phóng & góc xoay"
                >
                  <Sliders className="w-3.5 h-3.5 text-sky-600" />
                  <span>Sửa</span>
                </button>

                <label
                  htmlFor={`file-input-${index}`}
                  data-no-export="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="no-export flex items-center gap-1 bg-stone-900/90 hover:bg-black text-white text-[11px] font-semibold px-2 py-1.5 rounded-lg shadow-md transition cursor-pointer scale-95 hover:scale-100 backdrop-blur-xs"
                  title="Tải ảnh mới từ thiết bị"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Đổi</span>
                </label>
              </div>
            )}
          </div>
        ) : (
          <label
            htmlFor={`file-input-${index}`}
            className="w-full h-full flex flex-col items-center justify-center p-3 text-stone-400 hover:text-stone-600 hover:bg-stone-200/60 transition cursor-pointer border border-dashed border-stone-300 rounded-lg group/placeholder"
          >
            <div className="w-8 h-8 rounded-full bg-white shadow-xs flex items-center justify-center mb-1 group-hover/placeholder:scale-110 transition">
              <Plus className="w-4 h-4 text-stone-500" />
            </div>
            <span className="text-[11px] font-medium text-stone-500 text-center">
              Khung #{index + 1}
            </span>
            <span className="text-[9px] text-stone-400 text-center">Kéo thả hoặc bấm để tải ảnh</span>
          </label>
        )}
      </div>
    );
  };

  const renderTypographyBlock = () => {
    if (textConfig.showText === false) return null;
    return (
      <div className="flex flex-col items-center justify-center text-center p-1 sm:p-2 h-full select-none">
        {/* Tagline */}
        {textConfig.tagline && (
          <p
            style={{
              fontFamily: textConfig.taglineFont,
              fontSize: `${textConfig.taglineFontSize}px`,
              color: textConfig.taglineColor,
              letterSpacing: `${textConfig.taglineLetterSpacing}px`,
              textTransform: textConfig.textUppercase ? 'uppercase' : 'none',
            }}
            className="font-semibold mb-2 leading-tight tracking-widest"
          >
            {textConfig.tagline}
          </p>
        )}

        {/* Date Display */}
        {textConfig.dateText && (
          <div
            style={{
              fontFamily: textConfig.dateFont,
              fontSize: `${textConfig.dateFontSize}px`,
              color: textConfig.dateColor,
              letterSpacing: `${textConfig.dateLetterSpacing}px`,
            }}
            className="font-extrabold my-2 leading-[0.95] whitespace-pre-line tracking-tight"
          >
            {textConfig.dateText}
          </div>
        )}

        {/* Couple Names Block */}
        <div className="mt-3 mb-2 flex flex-col items-center">
          <span
            style={{
              fontFamily: textConfig.namesFont,
              fontSize: `${textConfig.namesFontSize}px`,
              color: textConfig.namesColor,
              textTransform: textConfig.textUppercase ? 'uppercase' : 'none',
            }}
            className="font-bold tracking-wider leading-snug"
          >
            {textConfig.groomName}
          </span>

          <span
            style={{
              fontFamily: textConfig.connectorFont,
              fontSize: `${Math.round(textConfig.namesFontSize * 0.95)}px`,
              color: textConfig.namesColor,
            }}
            className="my-0.5 font-normal italic"
          >
            {textConfig.connector}
          </span>

          <span
            style={{
              fontFamily: textConfig.namesFont,
              fontSize: `${textConfig.namesFontSize}px`,
              color: textConfig.namesColor,
              textTransform: textConfig.textUppercase ? 'uppercase' : 'none',
            }}
            className="font-bold tracking-wider leading-snug"
          >
            {textConfig.brideName}
          </span>
        </div>

        {/* Subtext */}
        {textConfig.subtext && (
          <p
            style={{
              fontFamily: textConfig.subtextFont,
              fontSize: `${textConfig.subtextFontSize}px`,
              color: textConfig.subtextColor,
            }}
            className="mt-2 text-stone-600 tracking-wide font-light max-w-xs"
          >
            {textConfig.subtext}
          </p>
        )}
      </div>
    );
  };

  return (
    <div 
      ref={wrapperRef}
      className="w-full flex justify-center items-start py-1 sm:py-2 px-2 overflow-hidden" 
      style={{ height: baseHeight * scale + 16 }}
    >
      <div 
        style={{ 
          width: baseWidth, 
          height: baseHeight, 
          transform: `scale(${scale})`, 
          transformOrigin: 'top center',
          transition: 'transform 0.1s ease-out'
        }}
        className="flex shrink-0 justify-center"
      >
        <div
          id="poster-root"
          ref={posterRef}
          className="relative bg-white shadow-2xl transition-all duration-300 overflow-hidden flex flex-col w-full h-full"
          style={{
            backgroundColor: posterSettings.bgColor,
            padding: `${posterSettings.outerMargin}px`,
            border:
              posterSettings.borderStyle === 'thin-line'
                ? `1px solid ${posterSettings.borderColor}`
                : posterSettings.borderStyle === 'gold-border'
                ? `3px double #d97706`
                : 'none',
          }}
        >
        {/* Decorative inner line frame if gold border style */}
        {posterSettings.borderStyle === 'double-frame' && (
          <div
            className="absolute inset-3 border border-amber-500/40 pointer-events-none rounded-xs"
            style={{ margin: `${posterSettings.outerMargin - 8}px` }}
          />
        )}

        {/* Layout Template: AI Full Frame (1 ảnh đơn tràn toàn khung hình 60x90 cm) */}
        {templateId === 'ai-full-frame' && (
          <div className="w-full h-full relative overflow-hidden flex flex-col">
            {/* Slot 0: 100% full-frame photo */}
            <div className="w-full h-full relative">
              {renderSlot(0, 'w-full h-full absolute inset-0')}

              {/* Quick AI Background Action Floating Badge (Hidden during export) */}
              {!isExporting && (
                <div data-no-export="true" className="no-export absolute top-3 left-3 z-20 flex items-center gap-2">
                  <button
                    type="button"
                    data-no-export="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onOpenAIBackground) onOpenAIBackground(0);
                    }}
                    className="no-export flex items-center gap-1.5 px-3 py-1.5 bg-stone-900/85 hover:bg-stone-950 text-white text-xs font-semibold rounded-full shadow-lg backdrop-blur-md transition transform hover:scale-105 cursor-pointer border border-white/20 active:scale-95"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                    <span>Ghép Phông AI</span>
                  </button>
                </div>
              )}

              {/* Elegant Text Overlay (Conditionally rendered when showText !== false) */}
              {textConfig.showText !== false && (
                <div className="absolute inset-x-0 bottom-0 z-10 pt-20 pb-7 px-6 bg-gradient-to-t from-stone-950/80 via-stone-950/35 to-transparent flex flex-col items-center text-center pointer-events-none select-none">
                  {textConfig.tagline && (
                    <p
                      style={{
                        fontFamily: textConfig.taglineFont,
                        fontSize: `${Math.round(textConfig.taglineFontSize * 1.05)}px`,
                        color: '#ffffff',
                        letterSpacing: `${textConfig.taglineLetterSpacing + 1}px`,
                        textTransform: textConfig.textUppercase ? 'uppercase' : 'none',
                        textShadow: '0 2px 8px rgba(0,0,0,0.7)',
                      }}
                      className="font-semibold mb-2 leading-tight tracking-widest"
                    >
                      {textConfig.tagline}
                    </p>
                  )}

                  {/* Couple Names */}
                  <div className="flex items-center justify-center gap-2.5 my-1">
                    <span
                      style={{
                        fontFamily: textConfig.namesFont,
                        fontSize: `${Math.round(textConfig.namesFontSize * 1.25)}px`,
                        color: '#ffffff',
                        textTransform: textConfig.textUppercase ? 'uppercase' : 'none',
                        textShadow: '0 2px 10px rgba(0,0,0,0.8)',
                      }}
                      className="font-bold tracking-wider leading-snug drop-shadow-md"
                    >
                      {textConfig.groomName}
                    </span>

                    <span
                      style={{
                        fontFamily: textConfig.connectorFont,
                        fontSize: `${Math.round(textConfig.namesFontSize * 1.1)}px`,
                        color: '#fef08a',
                        textShadow: '0 2px 8px rgba(0,0,0,0.7)',
                      }}
                      className="font-normal italic"
                    >
                      {textConfig.connector}
                    </span>

                    <span
                      style={{
                        fontFamily: textConfig.namesFont,
                        fontSize: `${Math.round(textConfig.namesFontSize * 1.25)}px`,
                        color: '#ffffff',
                        textTransform: textConfig.textUppercase ? 'uppercase' : 'none',
                        textShadow: '0 2px 10px rgba(0,0,0,0.8)',
                      }}
                      className="font-bold tracking-wider leading-snug drop-shadow-md"
                    >
                      {textConfig.brideName}
                    </span>
                  </div>

                  {/* Wedding Date */}
                  {textConfig.dateText && (
                    <div
                      style={{
                        fontFamily: textConfig.dateFont,
                        fontSize: `${Math.round(textConfig.dateFontSize * 0.5)}px`,
                        color: '#f5f5f4',
                        letterSpacing: `${textConfig.dateLetterSpacing}px`,
                        textShadow: '0 2px 8px rgba(0,0,0,0.7)',
                      }}
                      className="font-bold mt-1 leading-snug whitespace-pre-line tracking-wider"
                    >
                      {textConfig.dateText.replace('\n', '  •  ')}
                    </div>
                  )}

                  {/* Subtext */}
                  {textConfig.subtext && (
                    <p
                      style={{
                        fontFamily: textConfig.subtextFont,
                        fontSize: `${textConfig.subtextFontSize}px`,
                        color: '#e7e5e4',
                        textShadow: '0 1px 4px rgba(0,0,0,0.7)',
                      }}
                      className="mt-1.5 tracking-wide font-light max-w-sm"
                    >
                      {textConfig.subtext}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Layout Template 1: Classic 10-Grid (Exact layout from user's sample) */}
        {templateId === 'classic-10' && (
          <div
            className="w-full h-full grid grid-cols-3 grid-rows-4"
            style={{ gap: `${posterSettings.gap}px` }}
          >
            {/* Row 1: Top 3 photos */}
            {renderSlot(0, 'col-start-1 row-start-1 w-full h-full')}
            {renderSlot(1, 'col-start-2 row-start-1 w-full h-full')}
            {renderSlot(2, 'col-start-3 row-start-1 w-full h-full')}

            {/* Row 2: Left & Right photos */}
            {renderSlot(3, 'col-start-1 row-start-2 w-full h-full')}

            {/* Center Typography Block spanning row 2 and row 3 in column 2 */}
            <div className="col-start-2 row-start-2 row-span-2 w-full h-full flex items-center justify-center overflow-hidden">
              {renderTypographyBlock()}
            </div>

            {renderSlot(4, 'col-start-3 row-start-2 w-full h-full')}

            {/* Row 3: Left & Right photos */}
            {renderSlot(5, 'col-start-1 row-start-3 w-full h-full')}
            {renderSlot(6, 'col-start-3 row-start-3 w-full h-full')}

            {/* Row 4: Bottom 3 photos */}
            {renderSlot(7, 'col-start-1 row-start-4 w-full h-full')}
            {renderSlot(8, 'col-start-2 row-start-4 w-full h-full')}
            {renderSlot(9, 'col-start-3 row-start-4 w-full h-full')}
          </div>
        )}

        {/* Layout Template 2: Asymmetric 6 Photo Grid with Bottom Typography */}
        {templateId === 'asymmetric-6' && (
          <div className="w-full h-full flex flex-col justify-between overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top 6-Photo Asymmetric Wall (approx 72% height) */}
            <div className="flex-1 flex flex-col justify-between min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              {/* Row 1: Left 42%, Right 58% */}
              <div className="flex-1 flex min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
                {renderSlot(0, 'w-[42%] h-full')}
                {renderSlot(1, 'w-[58%] h-full')}
              </div>

              {/* Row 2: Left 58%, Right 42% (Inverted) */}
              <div className="flex-1 flex min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
                {renderSlot(2, 'w-[58%] h-full')}
                {renderSlot(3, 'w-[42%] h-full')}
              </div>

              {/* Row 3: Left 42%, Right 58% */}
              <div className="flex-1 flex min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
                {renderSlot(4, 'w-[42%] h-full')}
                {renderSlot(5, 'w-[58%] h-full')}
              </div>
            </div>

            {/* Bottom Elegant Typography Banner */}
            <div className="pt-2 pb-1 px-2 flex flex-col items-center justify-center text-center relative shrink-0">
              {/* Custom Save the Date with Cursive 'the' */}
              <div className="flex items-center justify-center gap-2 mb-0.5">
                <span
                  style={{
                    fontFamily: textConfig.taglineFont,
                    color: textConfig.taglineColor,
                    letterSpacing: '3px',
                  }}
                  className="font-bold text-xs sm:text-sm uppercase"
                >
                  SAVE
                </span>
                <span
                  style={{
                    fontFamily: 'Great Vibes',
                    color: textConfig.taglineColor,
                  }}
                  className="text-lg sm:text-xl italic font-normal -my-1"
                >
                  the
                </span>
                <span
                  style={{
                    fontFamily: textConfig.taglineFont,
                    color: textConfig.taglineColor,
                    letterSpacing: '3px',
                  }}
                  className="font-bold text-xs sm:text-sm uppercase"
                >
                  DATE
                </span>
              </div>

              {/* Names */}
              <div className="my-0.5">
                <span
                  style={{
                    fontFamily: textConfig.namesFont,
                    fontSize: `${Math.max(textConfig.namesFontSize, 20)}px`,
                    color: textConfig.namesColor,
                  }}
                  className="font-extrabold tracking-wider uppercase"
                >
                  {textConfig.groomName} {textConfig.connector} {textConfig.brideName}
                </span>
              </div>

              {/* Quote / Subtext */}
              {textConfig.subtext && (
                <p
                  style={{
                    fontFamily: textConfig.subtextFont,
                    color: textConfig.subtextColor,
                  }}
                  className="text-[11px] italic tracking-wide text-stone-600 mt-0.5"
                >
                  “{textConfig.subtext}”
                </p>
              )}
            </div>
          </div>
        )}

        {/* Layout Template 3: LOVE Banner 8 (L-O-V-E Cutout Overlay Layout) */}
        {templateId === 'love-banner-8' && (
          <div className="w-full h-full flex flex-col justify-between overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top 8-Photo Wall with L-O-V-E Cutouts */}
            <div className="flex-1 flex flex-col justify-between min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              {/* Row 1: 2 Photos with Letter "L" Cutout Overlay */}
              <div className="flex-1 flex min-h-0 relative" style={{ gap: `${posterSettings.gap}px` }}>
                {renderSlot(0, 'w-1/2 h-full')}
                {renderSlot(1, 'w-1/2 h-full')}
                {/* Center Letter L Overlay */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                  <svg className="h-[98%] w-auto overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
                    <text
                      x="50"
                      y="52"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={posterSettings.bgColor || '#ffffff'}
                      fontFamily="Bodoni Moda, Georgia, serif"
                      fontWeight="900"
                      fontSize="110"
                    >
                      L
                    </text>
                  </svg>
                </div>
              </div>

              {/* Row 2: 2 Photos with Letter "O" Cutout Overlay */}
              <div className="flex-1 flex min-h-0 relative" style={{ gap: `${posterSettings.gap}px` }}>
                {renderSlot(2, 'w-1/2 h-full')}
                {renderSlot(3, 'w-1/2 h-full')}
                {/* Center Letter O Overlay */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                  <svg className="h-[98%] w-auto overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
                    <text
                      x="50"
                      y="52"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={posterSettings.bgColor || '#ffffff'}
                      fontFamily="Bodoni Moda, Georgia, serif"
                      fontWeight="900"
                      fontSize="110"
                    >
                      O
                    </text>
                  </svg>
                </div>
              </div>

              {/* Row 3: 2 Photos with Letter "V" Cutout Overlay */}
              <div className="flex-1 flex min-h-0 relative" style={{ gap: `${posterSettings.gap}px` }}>
                {renderSlot(4, 'w-1/2 h-full')}
                {renderSlot(5, 'w-1/2 h-full')}
                {/* Center Letter V Overlay */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                  <svg className="h-[98%] w-auto overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
                    <text
                      x="50"
                      y="52"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={posterSettings.bgColor || '#ffffff'}
                      fontFamily="Bodoni Moda, Georgia, serif"
                      fontWeight="900"
                      fontSize="110"
                    >
                      V
                    </text>
                  </svg>
                </div>
              </div>

              {/* Row 4: 2 Photos with Letter "E" Cutout Overlay */}
              <div className="flex-1 flex min-h-0 relative" style={{ gap: `${posterSettings.gap}px` }}>
                {renderSlot(6, 'w-1/2 h-full')}
                {renderSlot(7, 'w-1/2 h-full')}
                {/* Center Letter E Overlay */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                  <svg className="h-[98%] w-auto overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
                    <text
                      x="50"
                      y="52"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={posterSettings.bgColor || '#ffffff'}
                      fontFamily="Bodoni Moda, Georgia, serif"
                      fontWeight="900"
                      fontSize="110"
                    >
                      E
                    </text>
                  </svg>
                </div>
              </div>
            </div>

            {/* Bottom Elegant Typography */}
            <div className="pt-2 pb-1.5 px-2 flex flex-col items-center justify-center text-center shrink-0">
              {/* Save the Date */}
              <div
                style={{
                  fontFamily: textConfig.taglineFont,
                  color: textConfig.taglineColor,
                  letterSpacing: '4px',
                }}
                className="text-[11px] sm:text-xs tracking-[0.3em] uppercase font-semibold text-stone-700 mb-1"
              >
                {textConfig.tagline || 'SAVE THE DATE'}
              </div>

              {/* Names with Connector */}
              <div className="flex items-center justify-center gap-1.5 my-0.5">
                <span
                  style={{
                    fontFamily: textConfig.namesFont,
                    color: textConfig.namesColor,
                  }}
                  className="font-bold text-sm sm:text-base uppercase tracking-wider"
                >
                  {textConfig.groomName}
                </span>
                <span
                  style={{
                    fontFamily: 'Great Vibes',
                    color: textConfig.namesColor,
                  }}
                  className="text-base sm:text-lg italic font-normal px-0.5"
                >
                  {textConfig.connector || 'and'}
                </span>
                <span
                  style={{
                    fontFamily: textConfig.namesFont,
                    color: textConfig.namesColor,
                  }}
                  className="font-bold text-sm sm:text-base uppercase tracking-wider"
                >
                  {textConfig.brideName}
                </span>
              </div>

              {/* Date */}
              <div
                style={{
                  fontFamily: textConfig.dateFont,
                  color: textConfig.dateColor,
                  letterSpacing: '2px',
                }}
                className="text-xs sm:text-sm font-bold tracking-widest text-stone-800 mt-1"
              >
                {textConfig.dateText ? textConfig.dateText.replace(/\n/g, ' . ') : '10.08.2026'}
              </div>
            </div>
          </div>
        )}

        {/* Layout Template 4: Heart Mosaic 18 (Dear Love... Layout) */}
        {templateId === 'heart-mosaic-18' && (
          <div className="w-full h-full flex flex-col justify-between overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top Tagline Header: Dear love... */}
            <div className="pt-2 pb-1 text-center shrink-0">
              <span
                style={{
                  fontFamily: textConfig.taglineFont === 'Montserrat' ? 'Great Vibes, cursive' : textConfig.taglineFont,
                  color: textConfig.taglineColor || '#1c1917',
                }}
                className="text-2xl sm:text-3xl italic font-normal tracking-wide"
              >
                {textConfig.tagline || 'Dear love...'}
              </span>
            </div>

            {/* Heart Collage Wall (Grid of 7 Cols x 7 Rows) */}
            <div className="flex-1 min-h-0 grid grid-cols-7 grid-rows-7 p-1 items-center justify-center" style={{ gap: `${Math.max(2, posterSettings.gap - 2)}px` }}>
              {/* Row 1: Top Lobes (4 photos) */}
              <div className="col-start-2 row-start-1 w-full h-full">{renderSlot(1, 'w-full h-full')}</div>
              <div className="col-start-3 row-start-1 w-full h-full">{renderSlot(2, 'w-full h-full')}</div>
              <div className="col-start-5 row-start-1 w-full h-full">{renderSlot(3, 'w-full h-full')}</div>
              <div className="col-start-6 row-start-1 w-full h-full">{renderSlot(4, 'w-full h-full')}</div>

              {/* Row 2: Upper Arch (6 photos) */}
              <div className="col-start-1 row-start-2 w-full h-full">{renderSlot(5, 'w-full h-full')}</div>
              <div className="col-start-2 row-start-2 w-full h-full">{renderSlot(6, 'w-full h-full')}</div>
              <div className="col-start-3 row-start-2 w-full h-full">{renderSlot(7, 'w-full h-full')}</div>
              <div className="col-start-5 row-start-2 w-full h-full">{renderSlot(8, 'w-full h-full')}</div>
              <div className="col-start-6 row-start-2 w-full h-full">{renderSlot(9, 'w-full h-full')}</div>
              <div className="col-start-7 row-start-2 w-full h-full">{renderSlot(10, 'w-full h-full')}</div>

              {/* Center Main Featured Photo (Spans cols 3 to 5, rows 3 to 5) */}
              <div className="col-start-3 col-span-3 row-start-3 row-span-3 w-full h-full z-10 shadow-sm rounded-sm overflow-hidden">
                {renderSlot(0, 'w-full h-full')}
              </div>

              {/* Left Side Main Portrait Frame (Spans cols 1 to 2, rows 3 to 4) */}
              <div className="col-start-1 col-span-2 row-start-3 row-span-2 w-full h-full rounded-sm overflow-hidden">
                {renderSlot(11, 'w-full h-full')}
              </div>

              {/* Right Side Main Portrait Frame (Spans cols 6 to 7, rows 3 to 4) */}
              <div className="col-start-6 col-span-2 row-start-3 row-span-2 w-full h-full rounded-sm overflow-hidden">
                {renderSlot(12, 'w-full h-full')}
              </div>

              {/* Row 5 Lower Taper Left & Right Side */}
              <div className="col-start-2 row-start-5 w-full h-full">{renderSlot(13, 'w-full h-full')}</div>
              <div className="col-start-6 row-start-5 w-full h-full">{renderSlot(14, 'w-full h-full')}</div>

              {/* Row 6 Bottom Taper (3 photos under center photo) */}
              <div className="col-start-3 row-start-6 w-full h-full">{renderSlot(15, 'w-full h-full')}</div>
              <div className="col-start-4 row-start-6 w-full h-full">{renderSlot(16, 'w-full h-full')}</div>
              <div className="col-start-5 row-start-6 w-full h-full">{renderSlot(17, 'w-full h-full')}</div>

              {/* Row 7 Pointed Bottom Tip */}
              <div className="col-start-4 row-start-7 w-full h-full">{renderSlot(18, 'w-full h-full')}</div>
            </div>

            {/* Bottom Section: Floral Branch Ornament + Names + Date */}
            <div className="pt-1 pb-2 px-2 flex flex-col items-center justify-center text-center shrink-0">
              {/* Floral Branch Line Art SVG */}
              <div className="my-1 opacity-75 text-stone-700">
                <svg width="120" height="28" viewBox="0 0 120 28" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
                  {/* Stem */}
                  <path d="M10 14 C35 12, 85 16, 110 14" />
                  {/* Leaves & Flower Buds */}
                  <path d="M30 13 C25 6, 38 4, 30 13" fill="currentColor" fillOpacity="0.1" />
                  <path d="M45 14 C40 22, 52 24, 45 14" fill="currentColor" fillOpacity="0.1" />
                  <path d="M60 13 C55 5, 68 3, 60 13" fill="currentColor" fillOpacity="0.15" />
                  <path d="M75 15 C70 23, 82 25, 75 15" fill="currentColor" fillOpacity="0.1" />
                  <path d="M90 13 C85 6, 98 4, 90 13" fill="currentColor" fillOpacity="0.1" />
                  {/* Small Petal Circles */}
                  <circle cx="60" cy="4" r="2.5" fill="currentColor" fillOpacity="0.2" />
                  <circle cx="45" cy="24" r="2" fill="currentColor" fillOpacity="0.2" />
                  <circle cx="75" cy="25" r="2" fill="currentColor" fillOpacity="0.2" />
                </svg>
              </div>

              {/* Groom & Bride Names */}
              <div className="flex items-center justify-center gap-2 my-0.5">
                <span
                  style={{
                    fontFamily: textConfig.namesFont,
                    color: textConfig.namesColor,
                  }}
                  className="font-bold text-base sm:text-lg uppercase tracking-[0.15em]"
                >
                  {textConfig.groomName}
                </span>
                <span
                  style={{
                    fontFamily: 'Great Vibes, cursive',
                    color: textConfig.namesColor,
                  }}
                  className="text-lg sm:text-xl italic font-normal px-1"
                >
                  {textConfig.connector || '&'}
                </span>
                <span
                  style={{
                    fontFamily: textConfig.namesFont,
                    color: textConfig.namesColor,
                  }}
                  className="font-bold text-base sm:text-lg uppercase tracking-[0.15em]"
                >
                  {textConfig.brideName}
                </span>
              </div>

              {/* Date */}
              <div
                style={{
                  fontFamily: textConfig.dateFont,
                  color: textConfig.dateColor,
                }}
                className="text-xs sm:text-sm font-medium tracking-[0.3em] text-stone-700 mt-0.5"
              >
                {textConfig.dateText ? textConfig.dateText.replace(/\n/g, ' / ') : '15 / 05 / 2026'}
              </div>
            </div>
          </div>
        )}

        {/* Layout Template 5: Hero 13-Mosaic (Top Large Hero + 4x3 Grid + Bottom Love Trip Typography) */}
        {templateId === 'hero-mosaic-13' && (
          <div className="w-full h-full flex flex-col justify-between overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top Hero Featured Photo (approx 42% height) */}
            <div className="w-full h-[42%] min-h-0">
              {renderSlot(0, 'w-full h-full')}
            </div>

            {/* Middle 4x3 Grid Wall (12 Photos, approx 42% height) */}
            <div
              className="w-full h-[42%] min-h-0 grid grid-cols-4 grid-rows-3"
              style={{ gap: `${posterSettings.gap}px` }}
            >
              {/* Row 1 */}
              {renderSlot(1, 'w-full h-full')}
              {renderSlot(2, 'w-full h-full')}
              {renderSlot(3, 'w-full h-full')}
              {renderSlot(4, 'w-full h-full')}
              {/* Row 2 */}
              {renderSlot(5, 'w-full h-full')}
              {renderSlot(6, 'w-full h-full')}
              {renderSlot(7, 'w-full h-full')}
              {renderSlot(8, 'w-full h-full')}
              {/* Row 3 */}
              {renderSlot(9, 'w-full h-full')}
              {renderSlot(10, 'w-full h-full')}
              {renderSlot(11, 'w-full h-full')}
              {renderSlot(12, 'w-full h-full')}
            </div>

            {/* Bottom Elegant Typography (approx 16% height) */}
            <div className="w-full h-[16%] min-h-0 flex flex-col justify-center px-4 py-1 select-none">
              <div className="flex items-center justify-between w-full">
                {/* Left Side: Tagline + Double Line Names */}
                <div className="flex flex-col items-start justify-center">
                  {textConfig.tagline && (
                    <span
                      style={{
                        fontFamily: 'Cormorant Garamond, Georgia, serif',
                        fontSize: '11px',
                        letterSpacing: '1.5px',
                        color: textConfig.taglineColor || '#57534e',
                      }}
                      className="italic font-light mb-0.5"
                    >
                      {textConfig.tagline}
                    </span>
                  )}
                  <div className="flex flex-col">
                    <span
                      style={{
                        fontFamily: textConfig.namesFont || 'Cinzel, Bodoni Moda, serif',
                        fontSize: `${Math.max(16, Math.min(24, textConfig.namesFontSize))}px`,
                        color: textConfig.namesColor || '#1c1917',
                        letterSpacing: '3px',
                      }}
                      className="font-normal uppercase tracking-[0.2em] leading-tight"
                    >
                      {textConfig.groomName || 'ANH & THAO'}
                    </span>
                    <span
                      style={{
                        fontFamily: textConfig.namesFont || 'Cinzel, Bodoni Moda, serif',
                        fontSize: `${Math.max(16, Math.min(24, textConfig.namesFontSize))}px`,
                        color: textConfig.namesColor || '#1c1917',
                        letterSpacing: '3px',
                      }}
                      className="font-normal uppercase tracking-[0.2em] leading-tight"
                    >
                      {textConfig.brideName || 'MINH TÂM'}
                    </span>
                  </div>
                </div>

                {/* Right Side: Love Trip Calligraphy */}
                <div className="flex flex-col items-center justify-center pl-2">
                  <div className="flex flex-col items-end leading-none">
                    <span
                      style={{
                        fontFamily: 'Great Vibes, cursive',
                        fontSize: '36px',
                        color: textConfig.namesColor || '#1c1917',
                        lineHeight: 0.8,
                      }}
                      className="italic font-normal transform -rotate-6 mr-3"
                    >
                      Love
                    </span>
                    <span
                      style={{
                        fontFamily: 'Great Vibes, cursive',
                        fontSize: '42px',
                        color: textConfig.namesColor || '#1c1917',
                        lineHeight: 0.85,
                      }}
                      className="italic font-normal transform -rotate-3"
                    >
                      Trip
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Layout Template 6: Editorial 5 (Korean Magazine Layout with Integrated Typography) */}
        {templateId === 'editorial-5' && (
          <div className="w-full h-full flex overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Left Column (58% width): Top Tall Hero with Typography + Bottom Photo */}
            <div className="w-[58%] h-full flex flex-col justify-between" style={{ gap: `${posterSettings.gap}px` }}>
              {/* Top Tall Hero Slot (62% height) with Header Typography Overlay */}
              <div className="w-full h-[62%] min-h-0 relative">
                {renderSlot(0, 'w-full h-full')}
                {/* Elegant Top Overlay Typography */}
                <div className="absolute top-0 inset-x-0 p-3 pt-3.5 bg-gradient-to-b from-stone-900/60 via-stone-900/20 to-transparent pointer-events-none z-10 text-white select-none">
                  <div className="flex items-start justify-between w-full">
                    <div className="flex flex-col">
                      {textConfig.tagline && (
                        <span
                          style={{
                            fontFamily: 'Cormorant Garamond, Georgia, serif',
                            fontSize: '10px',
                            letterSpacing: '1.5px',
                          }}
                          className="italic font-light text-white/90 drop-shadow-xs mb-0.5"
                        >
                          {textConfig.tagline}
                        </span>
                      )}
                      <span
                        style={{
                          fontFamily: textConfig.namesFont || 'Cinzel, Bodoni Moda, serif',
                          fontSize: '15px',
                          letterSpacing: '2.5px',
                        }}
                        className="font-normal uppercase tracking-[0.2em] text-white drop-shadow-md leading-tight"
                      >
                        {textConfig.groomName || 'ANH & THAO'}
                      </span>
                      <span
                        style={{
                          fontFamily: textConfig.namesFont || 'Cinzel, Bodoni Moda, serif',
                          fontSize: '15px',
                          letterSpacing: '2.5px',
                        }}
                        className="font-normal uppercase tracking-[0.2em] text-white drop-shadow-md leading-tight"
                      >
                        {textConfig.brideName || 'MINH TÂM'}
                      </span>
                    </div>

                    {/* Script Love Trip */}
                    <div className="flex flex-col items-end leading-none pr-1">
                      <span
                        style={{
                          fontFamily: 'Great Vibes, cursive',
                          fontSize: '30px',
                          lineHeight: 0.8,
                        }}
                        className="italic font-normal text-white drop-shadow-md transform -rotate-6 mr-2"
                      >
                        Love
                      </span>
                      <span
                        style={{
                          fontFamily: 'Great Vibes, cursive',
                          fontSize: '34px',
                          lineHeight: 0.85,
                        }}
                        className="italic font-normal text-white drop-shadow-md transform -rotate-3"
                      >
                        Trip
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Horizontal Photo (38% height) */}
              <div className="w-full h-[38%] min-h-0">
                {renderSlot(1, 'w-full h-full')}
              </div>
            </div>

            {/* Right Column (42% width): 3 Vertically Stacked Photos */}
            <div className="w-[42%] h-full flex flex-col justify-between" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-full h-[33.33%] min-h-0">
                {renderSlot(2, 'w-full h-full')}
              </div>
              <div className="w-full h-[33.33%] min-h-0">
                {renderSlot(3, 'w-full h-full')}
              </div>
              <div className="w-full h-[33.33%] min-h-0">
                {renderSlot(4, 'w-full h-full')}
              </div>
            </div>
          </div>
        )}

        {/* Layout Template 7: Landscape Trio 10 (2 Large Heroes on Sides + 2x4 Middle Grid + Overlay Typography) */}
        {templateId === 'landscape-trio-10' && (
          <div className="w-full h-full flex overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Left Hero Column (~32% width) with Top Typography Overlay */}
            <div className="w-[32%] h-full relative min-h-0">
              {renderSlot(0, 'w-full h-full')}
              <div className="absolute top-0 inset-x-0 p-3 pt-3.5 bg-gradient-to-b from-stone-900/70 via-stone-900/30 to-transparent pointer-events-none z-10 text-white select-none">
                <div className="flex flex-col">
                  <span
                    style={{
                      fontFamily: textConfig.namesFont || 'Cinzel, Bodoni Moda, serif',
                      fontSize: '13px',
                      letterSpacing: '2px',
                    }}
                    className="font-normal uppercase text-white drop-shadow-md leading-tight mb-1"
                  >
                    {textConfig.groomName || 'PHUONG PHI'} & {textConfig.brideName || 'HUU PHUOC'}
                  </span>
                  <div className="text-[9px] text-white/90 font-light drop-shadow-xs leading-relaxed max-w-[95%]">
                    <span>SOMETIMES WHEN I LOOK INTO </span>
                    <span style={{ fontFamily: 'Great Vibes, cursive', fontSize: '15px' }} className="italic font-normal">your eyes,</span>
                    <div>I PRETEND YOU'RE MINE ALL THE DAMN TIME</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Middle 2x4 Grid (~34% width, 8 photos) */}
            <div
              className="w-[34%] h-full grid grid-cols-2 grid-rows-4 min-h-0"
              style={{ gap: `${posterSettings.gap}px` }}
            >
              {renderSlot(1, 'w-full h-full')}
              {renderSlot(2, 'w-full h-full')}
              {renderSlot(3, 'w-full h-full')}
              {renderSlot(4, 'w-full h-full')}
              {renderSlot(5, 'w-full h-full')}
              {renderSlot(6, 'w-full h-full')}
              {renderSlot(7, 'w-full h-full')}
              {renderSlot(8, 'w-full h-full')}
            </div>

            {/* Right Hero Column (~34% width) */}
            <div className="w-[34%] h-full min-h-0">
              {renderSlot(9, 'w-full h-full')}
            </div>
          </div>
        )}

        {/* Layout Template 8: Landscape Duo 6 (2 Left Stacked Photos + Right Typography & 2x2 Grid) */}
        {templateId === 'landscape-duo-6' && (
          <div className="w-full h-full flex overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Left Column (~46% width): 2 Stacked Photos */}
            <div className="w-[46%] h-full flex flex-col justify-between min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-full h-[42%] min-h-0">
                {renderSlot(0, 'w-full h-full')}
              </div>
              <div className="w-full h-[58%] min-h-0">
                {renderSlot(1, 'w-full h-full')}
              </div>
            </div>

            {/* Right Column (~54% width): Top Typography + Bottom 2x2 Grid */}
            <div className="w-[54%] h-full flex flex-col justify-between min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              {/* Top Typography Header */}
              <div className="w-full h-[34%] min-h-0 flex flex-col items-center justify-center text-center px-2 py-1 select-none">
                <div className="flex flex-col items-center leading-tight">
                  <span
                    style={{
                      fontFamily: textConfig.namesFont || 'Cinzel, Bodoni Moda, serif',
                      fontSize: '18px',
                      color: textConfig.namesColor || '#1c1917',
                      letterSpacing: '4px',
                    }}
                    className="font-light uppercase tracking-[0.25em]"
                  >
                    {textConfig.groomName || 'QUYNH CHI'}
                  </span>
                  <span
                    style={{
                      fontFamily: 'Great Vibes, cursive',
                      fontSize: '18px',
                      color: textConfig.namesColor || '#1c1917',
                      lineHeight: 1,
                    }}
                    className="my-[-2px] italic"
                  >
                    &
                  </span>
                  <span
                    style={{
                      fontFamily: textConfig.namesFont || 'Cinzel, Bodoni Moda, serif',
                      fontSize: '18px',
                      color: textConfig.namesColor || '#1c1917',
                      letterSpacing: '4px',
                    }}
                    className="font-light uppercase tracking-[0.25em]"
                  >
                    {textConfig.brideName || 'NGOC HUNG'}
                  </span>
                </div>

                {/* You make my heart happy */}
                <div className="flex flex-col items-center mt-1 text-stone-700">
                  <span
                    style={{
                      fontFamily: 'Bodoni Moda, Cormorant Garamond, serif',
                      fontSize: '24px',
                      fontStyle: 'italic',
                      lineHeight: 1,
                    }}
                    className="font-normal"
                  >
                    You
                  </span>
                  <div className="flex items-center gap-1 leading-none -mt-1">
                    <span
                      style={{
                        fontFamily: 'Bodoni Moda, Cormorant Garamond, serif',
                        fontSize: '17px',
                        fontStyle: 'italic',
                      }}
                    >
                      my
                    </span>
                    <span className="text-[8px] tracking-[2px] uppercase font-bold text-stone-500">
                      MAKE HEART
                    </span>
                  </div>
                  <span
                    style={{
                      fontFamily: 'Bodoni Moda, serif',
                      fontSize: '16px',
                      letterSpacing: '3px',
                    }}
                    className="font-normal uppercase italic tracking-[0.2em] -mt-0.5"
                  >
                    HAPPY
                  </span>
                </div>
              </div>

              {/* Bottom 2x2 Grid (4 photos) */}
              <div
                className="w-full h-[66%] min-h-0 grid grid-cols-2 grid-rows-2"
                style={{ gap: `${posterSettings.gap}px` }}
              >
                {renderSlot(2, 'w-full h-full')}
                {renderSlot(3, 'w-full h-full')}
                {renderSlot(4, 'w-full h-full')}
                {renderSlot(5, 'w-full h-full')}
              </div>
            </div>
          </div>
        )}

        {/* Layout Template 9: Landscape Story 8 (Left Big Hero with Header + Right 2x4 Grid with Heart Badge) */}
        {templateId === 'landscape-story-8' && (
          <div className="w-full h-full flex overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Left Column (~63% width): Top Typography + Bottom Big Hero Photo */}
            <div className="w-[63%] h-full flex flex-col justify-between min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              {/* Top Typography Header */}
              <div className="w-full h-[18%] min-h-0 flex flex-col items-start justify-center px-4 py-1 select-none">
                <span
                  style={{
                    fontFamily: textConfig.namesFont || 'Cinzel, Bodoni Moda, serif',
                    fontSize: '18px',
                    color: textConfig.namesColor || '#1c1917',
                    letterSpacing: '4px',
                  }}
                  className="font-normal uppercase tracking-[0.25em]"
                >
                  {textConfig.groomName || 'GIA BAO'} - {textConfig.brideName || 'TU ANH'}
                </span>
                <div className="flex items-center gap-3 mt-0.5">
                  <span
                    style={{
                      fontFamily: 'Alex Brush, Great Vibes, cursive',
                      fontSize: '26px',
                      color: textConfig.namesColor || '#1c1917',
                    }}
                    className="italic font-normal leading-none"
                  >
                    Enjoy the now
                  </span>
                  <span className="text-[9px] tracking-[2.5px] uppercase font-semibold text-stone-500">
                    FOCUS ON YOU
                  </span>
                </div>
              </div>

              {/* Bottom Big Hero Photo */}
              <div className="w-full h-[82%] min-h-0">
                {renderSlot(0, 'w-full h-full')}
              </div>
            </div>

            {/* Right Column (~37% width): 2x4 Grid with 7 Photos and 1 Love Forever Badge */}
            <div
              className="w-[37%] h-full grid grid-cols-2 grid-rows-4 min-h-0"
              style={{ gap: `${posterSettings.gap}px` }}
            >
              {renderSlot(1, 'w-full h-full')}
              {renderSlot(2, 'w-full h-full')}
              {renderSlot(3, 'w-full h-full')}
              {renderSlot(4, 'w-full h-full')}
              {renderSlot(5, 'w-full h-full')}
              {renderSlot(6, 'w-full h-full')}

              {/* Row 4: Left Cell Heart Emblem Badge */}
              <div className="w-full h-full bg-white flex flex-col items-center justify-center p-2 rounded-xs select-none shadow-2xs border border-stone-100">
                <svg width="42" height="38" viewBox="0 0 50 45" fill="none" className="text-red-500 drop-shadow-xs">
                  <path
                    d="M25 40 C25 40 5 26 5 14 C5 7 10 3 16 3 C20 3 23.5 6 25 9 C26.5 6 30 3 34 3 C40 3 45 7 45 14 C45 26 25 40 25 40 Z"
                    stroke="#ef4444"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path d="M12 16 C18 10 32 10 38 16" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
                  <path d="M10 20 C18 16 32 16 40 20" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
                  <path d="M14 26 C20 23 30 23 36 26" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
                  <path d="M18 31 C22 29 28 29 32 31" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <span
                  style={{ fontFamily: 'Bodoni Moda, serif', fontSize: '11px', letterSpacing: '1px' }}
                  className="text-stone-700 font-medium tracking-wider mt-1.5"
                >
                  Love forever
                </span>
              </div>

              {/* Row 4: Right Cell Photo */}
              {renderSlot(7, 'w-full h-full')}
            </div>
          </div>
        )}

        {/* Layout Template 10: Landscape London 11 (Panorama Magazine Collage with Center Love Trip) */}
        {templateId === 'landscape-london-11' && (
          <div className="w-full h-full flex overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Left Column (~30% width): Top, Mid (2 split), Bottom */}
            <div className="w-[30%] h-full flex flex-col justify-between min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-full h-[33%] min-h-0">
                {renderSlot(0, 'w-full h-full')}
              </div>
              <div className="w-full h-[34%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-1/2 h-full min-h-0">{renderSlot(1, 'w-full h-full')}</div>
                <div className="w-1/2 h-full min-h-0">{renderSlot(2, 'w-full h-full')}</div>
              </div>
              <div className="w-full h-[33%] min-h-0">
                {renderSlot(3, 'w-full h-full')}
              </div>
            </div>

            {/* Center Column (~30% width): Top, Mid Tall with Love Trip Overlay, Bottom */}
            <div className="w-[30%] h-full flex flex-col justify-between min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-full h-[25%] min-h-0">
                {renderSlot(4, 'w-full h-full')}
              </div>
              <div className="w-full h-[50%] min-h-0 relative">
                {renderSlot(5, 'w-full h-full')}
                <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-white pointer-events-none z-10 select-none drop-shadow-md">
                  <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '12px', letterSpacing: '1px' }} className="italic font-light text-white/90">
                    it's time for a
                  </span>
                  <div className="flex flex-col items-center leading-none -mt-1">
                    <span style={{ fontFamily: 'Great Vibes, cursive', fontSize: '44px', lineHeight: 0.8 }} className="italic font-normal transform -rotate-6">
                      Love
                    </span>
                    <span style={{ fontFamily: 'Great Vibes, cursive', fontSize: '48px', lineHeight: 0.85 }} className="italic font-normal transform -rotate-3 ml-2">
                      Trip
                    </span>
                  </div>
                </div>
              </div>
              <div className="w-full h-[25%] min-h-0">
                {renderSlot(6, 'w-full h-full')}
              </div>
            </div>

            {/* Right Column (~40% width): Top Wide, Mid (2 split), Bottom Wide */}
            <div className="w-[40%] h-full flex flex-col justify-between min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-full h-[33%] min-h-0">
                {renderSlot(7, 'w-full h-full')}
              </div>
              <div className="w-full h-[34%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-1/2 h-full min-h-0">{renderSlot(8, 'w-full h-full')}</div>
                <div className="w-1/2 h-full min-h-0">{renderSlot(9, 'w-full h-full')}</div>
              </div>
              <div className="w-full h-[33%] min-h-0">
                {renderSlot(10, 'w-full h-full')}
              </div>
            </div>
          </div>
        )}

        {templateId === 'grid-8-center-text' && (
          <div className="w-full h-full flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top Row */}
            <div className="w-full h-[33.33%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0">{renderSlot(0, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(1, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(2, 'w-full h-full')}</div>
            </div>
            {/* Middle Row */}
            <div className="w-full h-[33.34%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0">{renderSlot(3, 'w-full h-full')}</div>
              {/* Text Block */}
              <div className="w-1/3 h-full min-h-0 flex flex-col items-center justify-center p-2 sm:p-4 text-center">
                <div
                  style={{
                    fontFamily: textConfig.namesFont,
                    color: textConfig.namesColor,
                  }}
                  className="text-lg sm:text-2xl font-light mb-2"
                >
                  {textConfig.groomName}<br />&<br />{textConfig.brideName}
                </div>
                <div
                  style={{
                    fontFamily: textConfig.taglineFont === 'Montserrat' ? 'Great Vibes, cursive' : textConfig.taglineFont,
                    color: textConfig.taglineColor,
                  }}
                  className="text-xs sm:text-sm italic mb-2 mt-4"
                >
                  {textConfig.tagline}
                </div>
                <div
                  style={{
                    fontFamily: textConfig.dateFont,
                    color: textConfig.dateColor,
                  }}
                  className="text-[10px] sm:text-xs font-medium tracking-widest uppercase"
                >
                  {textConfig.dateText ? textConfig.dateText.replace(/\n/g, '.') : '29.03.2026'}
                </div>
              </div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(4, 'w-full h-full')}</div>
            </div>
            {/* Bottom Row */}
            <div className="w-full h-[33.33%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0">{renderSlot(5, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(6, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(7, 'w-full h-full')}</div>
            </div>
          </div>
        )}

        {templateId === 'hero-trio-3' && (
          <div className="w-full h-full flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Hero Image */}
            <div className="w-full h-[55%] min-h-0">
              {renderSlot(0, 'w-full h-full')}
            </div>
            {/* Text Block */}
            <div className="w-full h-[15%] min-h-0 flex flex-col items-center justify-center p-2 text-center">
              <div
                style={{
                  fontFamily: textConfig.taglineFont,
                  color: textConfig.taglineColor,
                  letterSpacing: '3px',
                }}
                className="text-[10px] sm:text-xs font-bold uppercase mb-2"
              >
                {textConfig.tagline}
              </div>
              <div
                style={{
                  fontFamily: textConfig.namesFont,
                  color: textConfig.namesColor,
                }}
                className="text-lg sm:text-2xl font-normal tracking-wide uppercase mb-2"
              >
                {textConfig.groomName} {textConfig.connector || '&'} {textConfig.brideName}
              </div>
              <div
                style={{
                  fontFamily: textConfig.subtextFont,
                  color: textConfig.subtextColor,
                }}
                className="text-[9px] sm:text-[10px] italic max-w-[80%] mx-auto"
              >
                {textConfig.subtext}
              </div>
            </div>
            {/* Bottom Photos */}
            <div className="w-full h-[30%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/2 h-full min-h-0">{renderSlot(1, 'w-full h-full')}</div>
              <div className="w-1/2 h-full min-h-0">{renderSlot(2, 'w-full h-full')}</div>
            </div>
          </div>
        )}

        {templateId === 'magazine-8' && (
          <div className="w-full h-full flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Row 1: Left 1/3, Right 2/3 */}
            <div className="w-full h-[30%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0">{renderSlot(0, 'w-full h-full')}</div>
              <div className="w-2/3 h-full min-h-0">{renderSlot(3, 'w-full h-full')}</div>
            </div>
            {/* Row 2: 3 columns */}
            <div className="w-full h-[40%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0">{renderSlot(1, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0 flex flex-col items-center justify-center p-3 text-center text-white overflow-hidden"
                style={{ backgroundColor: posterSettings.blockBgColor || '#8b988f' }}>
                <div
                  style={{
                    fontFamily: textConfig.subtextFont,
                  }}
                  className="text-[8px] sm:text-[9px] uppercase tracking-widest mb-4 opacity-80"
                >
                  FROM TODAY WE WILL GROW OLD TOGETHER
                </div>
                <div
                  style={{
                    fontFamily: textConfig.dateFont,
                    lineHeight: 1.1,
                  }}
                  className="text-3xl sm:text-4xl font-normal mb-4"
                >
                  {textConfig.dateText ? textConfig.dateText.replace(/\./g, '\n') : '29\n03\n26'}
                </div>
                <div
                  style={{
                    fontFamily: textConfig.namesFont,
                  }}
                  className="text-[10px] sm:text-xs font-medium tracking-wide uppercase flex flex-col items-center"
                >
                  <span>{textConfig.groomName}</span>
                  <span className="text-xl my-1" style={{ fontFamily: 'Great Vibes, cursive' }}>&</span>
                  <span>{textConfig.brideName}</span>
                </div>
              </div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(4, 'w-full h-full')}</div>
            </div>
            {/* Row 3: 3 columns, last col is 2 stacked */}
            <div className="w-full h-[30%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0">{renderSlot(2, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(5, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0 flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-full h-[50%] min-h-0">{renderSlot(6, 'w-full h-full')}</div>
                <div className="w-full h-[50%] min-h-0">{renderSlot(7, 'w-full h-full')}</div>
              </div>
            </div>
          </div>
        )}

        {templateId === 'asymmetric-7' && (
          <div className="w-full h-full flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Row 1 */}
            <div className="w-full h-[33.33%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0">{renderSlot(0, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(1, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0 flex flex-col items-start justify-center p-4">
                <div
                  style={{
                    fontFamily: textConfig.taglineFont,
                    color: textConfig.taglineColor,
                  }}
                  className="text-xl sm:text-2xl uppercase tracking-widest leading-snug font-medium"
                >
                  ETERNAL<br/>PROMISE
                </div>
              </div>
            </div>
            {/* Row 2 */}
            <div className="w-full h-[33.34%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0">{renderSlot(2, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(3, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(4, 'w-full h-full')}</div>
            </div>
            {/* Row 3 */}
            <div className="w-full h-[33.33%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-1/3 h-full min-h-0 flex flex-col items-center justify-end p-4 text-center">
                <div
                  style={{
                    fontFamily: textConfig.subtextFont,
                    color: textConfig.subtextColor,
                  }}
                  className="text-[8px] sm:text-[9px] font-bold uppercase tracking-widest leading-relaxed mb-4"
                >
                  LET ETERNAL MOMENT<br/>BECOME YOUR LOVE STORY
                </div>
              </div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(5, 'w-full h-full')}</div>
              <div className="w-1/3 h-full min-h-0">{renderSlot(6, 'w-full h-full')}</div>
            </div>
          </div>
        )}

        {/* Mẫu 21: Hộp đựng album 4 ảnh lưới 2x2 kèm khung chữ mờ THE WEDDING ở giữa */}
        {templateId === 'album-grid-4-overlay' && (
          <div className="w-full h-full relative overflow-hidden">
            {/* 2x2 Photo Grid */}
            <div
              className="w-full h-full grid grid-cols-2 grid-rows-2"
              style={{ gap: `${posterSettings.gap}px` }}
            >
              <div className="w-full h-full min-h-0">{renderSlot(0, 'w-full h-full')}</div>
              <div className="w-full h-full min-h-0">{renderSlot(1, 'w-full h-full')}</div>
              <div className="w-full h-full min-h-0">{renderSlot(2, 'w-full h-full')}</div>
              <div className="w-full h-full min-h-0">{renderSlot(3, 'w-full h-full')}</div>
            </div>

            {/* Center Translucent Dark Overlay Card */}
            {textConfig.showText !== false && (
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none select-none flex flex-col items-center justify-center text-center px-5 py-3.5"
                style={{
                  width: '45%',
                  minWidth: '210px',
                  backgroundColor: 'rgba(18, 14, 14, 0.54)',
                  backdropFilter: 'blur(1.5px)',
                }}
              >
                {/* Title: THE WEDDING */}
                {(() => {
                  const rawTag = (textConfig.tagline || '').trim();
                  const isDefaultTag = !rawTag || rawTag.toUpperCase() === 'SAVE THE DATE' || rawTag.toUpperCase() === 'THE WEDDING';
                  const titleFont = textConfig.taglineFont === 'Montserrat' ? 'Cormorant Garamond, Bodoni Moda, serif' : textConfig.taglineFont;
                  return isDefaultTag ? (
                    <div
                      style={{
                        fontFamily: titleFont,
                        color: '#ffffff',
                        letterSpacing: '0.06em',
                        lineHeight: 1.02,
                        textShadow: '0 2px 10px rgba(0,0,0,0.35)',
                      }}
                      className="flex flex-col items-center font-light uppercase"
                    >
                      <span className="text-[36px]">THE</span>
                      <span className="text-[36px]">WEDDING</span>
                    </div>
                  ) : (
                    <div
                      style={{
                        fontFamily: titleFont,
                        color: '#ffffff',
                        letterSpacing: '0.06em',
                        lineHeight: 1.05,
                        textShadow: '0 2px 10px rgba(0,0,0,0.35)',
                      }}
                      className="text-[30px] font-light uppercase"
                    >
                      {rawTag}
                    </div>
                  );
                })()}

                {/* Couple Names */}
                <div
                  style={{
                    fontFamily: textConfig.namesFont === 'Bodoni Moda' ? 'Cormorant Garamond, Playfair Display, serif' : textConfig.namesFont,
                    color: '#ffffff',
                    letterSpacing: '0.03em',
                    textShadow: '0 1px 6px rgba(0,0,0,0.45)',
                  }}
                  className="text-[16px] font-normal mt-1.5 leading-snug"
                >
                  {textConfig.groomName} {textConfig.connector === 'and' ? '&' : (textConfig.connector || '&')} {textConfig.brideName}
                </div>

                {/* Bottom-Right Date */}
                {textConfig.dateText && (
                  <div
                    style={{
                      fontFamily: textConfig.dateFont === 'Bodoni Moda' ? 'Cormorant Garamond, Montserrat, sans-serif' : textConfig.dateFont,
                      color: 'rgba(255,255,255,0.95)',
                      letterSpacing: '0.08em',
                      textShadow: '0 1px 4px rgba(0,0,0,0.45)',
                    }}
                    className="w-full text-right text-[13px] font-medium mt-1 pr-1"
                  >
                    {textConfig.dateText.replace(/\n/g, '.')}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Mẫu 22: Hộp đựng album 2 khung vòm Arch lồng chữ LO-VE & Happy Wedding viết tay */}
        {templateId === 'album-love-arch-2' && (
          <div className="w-full h-full relative overflow-hidden">
            {/* Top Handwritten Script Heading: Happy Wedding */}
            {textConfig.showText !== false && (
              <div
                className="absolute inset-x-0 top-[2.5%] z-30 flex justify-center pointer-events-none select-none px-4"
              >
                <span
                  style={{
                    fontFamily: textConfig.taglineFont === 'Montserrat' ? "'Alex Brush', 'Great Vibes', cursive" : textConfig.taglineFont,
                    color: textConfig.taglineColor || '#1c1917',
                    fontSize: '60px',
                    lineHeight: 1.05,
                    textShadow: '2px 5px 7px rgba(0,0,0,0.22)',
                  }}
                  className="font-normal tracking-wide"
                >
                  {!textConfig.tagline || textConfig.tagline.toUpperCase() === 'SAVE THE DATE'
                    ? 'Happy Wedding'
                    : textConfig.tagline}
                </span>
              </div>
            )}

            {/* Giant Muted Serif "LO" tucked behind upper-right arch */}
            <div
              className="absolute left-[13%] top-[26.5%] z-0 pointer-events-none select-none"
              style={{
                fontFamily: "'Cormorant Garamond', 'Bodoni Moda', Georgia, serif",
                fontSize: '148px',
                lineHeight: 0.82,
                color: '#767575',
                letterSpacing: '-0.02em',
                textShadow: '3px 6px 9px rgba(0,0,0,0.22)',
              }}
            >
              LO
            </div>

            {/* Upper-Right Arch Photo (Slot 0) + Curved Couple Names */}
            <div
              className="absolute right-[4.5%] top-[19.5%] w-[50%] h-[44.5%] z-10"
            >
              <div className="w-full h-full rounded-t-full overflow-hidden shadow-xs">
                {renderSlot(0, 'w-full h-full rounded-t-full')}
              </div>

              {/* Curved Couple Names along top-right arch rim */}
              {textConfig.showText !== false && (
                <svg
                  viewBox="0 0 264 160"
                  className="absolute top-0 left-0 w-full h-auto pointer-events-none select-none overflow-visible z-30"
                >
                  <defs>
                    <path
                      id="album-arch-top-names"
                      d="M -11,132 A 143,143 0 0,1 275,132"
                    />
                  </defs>
                  <text
                    fill={textConfig.namesColor || '#1c1917'}
                    fontSize="16.5"
                    fontWeight="500"
                    letterSpacing="0.6"
                    style={{
                      fontFamily: textConfig.namesFont === 'Bodoni Moda'
                        ? "'Cormorant Garamond', 'Playfair Display', serif"
                        : textConfig.namesFont,
                    }}
                  >
                    <textPath
                      href="#album-arch-top-names"
                      startOffset="56%"
                      textAnchor="middle"
                    >
                      {`${textConfig.groomName} ${textConfig.connector === 'and' ? '&' : (textConfig.connector || '&')} ${textConfig.brideName}`}
                    </textPath>
                  </text>
                </svg>
              )}
            </div>

            {/* Giant Muted Serif "VE" tucked behind lower-left arch */}
            <div
              className="absolute left-[54.5%] bottom-[13%] z-10 pointer-events-none select-none"
              style={{
                fontFamily: "'Cormorant Garamond', 'Bodoni Moda', Georgia, serif",
                fontSize: '148px',
                lineHeight: 0.82,
                color: '#767575',
                letterSpacing: '-0.02em',
                textShadow: '3px 6px 9px rgba(0,0,0,0.22)',
              }}
            >
              VE
            </div>

            {/* Lower-Left Arch Photo (Slot 1) with clean white separation ring + Curved Date */}
            <div
              className="absolute left-[5.5%] bottom-[3%] w-[54%] h-[46.5%] z-20"
            >
              <div
                className="w-full h-full rounded-t-full overflow-hidden"
                style={{
                  boxShadow: `0 0 0 6px ${posterSettings.bgColor || '#ffffff'}`,
                }}
              >
                {renderSlot(1, 'w-full h-full rounded-t-full')}
              </div>

              {/* Curved Date along upper-left arch rim */}
              {textConfig.showText !== false && textConfig.dateText && (
                <svg
                  viewBox="0 0 285 160"
                  className="absolute top-0 left-0 w-full h-auto pointer-events-none select-none overflow-visible z-30"
                >
                  <defs>
                    <path
                      id="album-arch-bottom-date"
                      d="M -11,142.5 A 153.5,153.5 0 0,1 296,142.5"
                    />
                  </defs>
                  <text
                    fill={textConfig.dateColor || '#1c1917'}
                    fontSize="14.5"
                    fontWeight="600"
                    letterSpacing="0.8"
                    style={{
                      fontFamily: textConfig.dateFont === 'Bodoni Moda'
                        ? "'Cormorant Garamond', 'Playfair Display', serif"
                        : textConfig.dateFont,
                    }}
                  >
                    <textPath
                      href="#album-arch-bottom-date"
                      startOffset="22%"
                      textAnchor="middle"
                    >
                      {textConfig.dateText.replace(/\n/g, '.')}
                    </textPath>
                  </text>
                </svg>
              )}
            </div>
          </div>
        )}

        {/* Mẫu 23: Hộp đựng album Đỏ Đô Hoàng Gia (1 ảnh lớn + 3 khung hoa văn cổ điển + Wedding Day) */}
        {templateId === 'album-royal-red-4' && (() => {
          const baseHex = (posterSettings.blockBgColor && posterSettings.blockBgColor !== '#8b988f')
            ? posterSettings.blockBgColor
            : '#780810';
          const hexClean = baseHex.replace('#', '');
          const r = parseInt(hexClean.substring(0, 2), 16) || 120;
          const g = parseInt(hexClean.substring(2, 4), 16) || 8;
          const b = parseInt(hexClean.substring(4, 6), 16) || 16;

          const renderFiligreeCorner = (posClass: string, transformVal: string) => (
            <svg
              viewBox="0 0 64 64"
              fill="none"
              className={`absolute ${posClass} w-[36px] h-[36px] pointer-events-none z-30`}
              style={{
                transform: transformVal,
                filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.45))',
              }}
            >
              {/* Ornate white baroque filigree corner flourish */}
              <path
                d="M6 58 C6 40 6 24 8 14 C10 8 16 6 26 6 L58 6"
                stroke="#ffffff"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <path
                d="M12 56 L12 16 C12 13 13 12 16 12 L56 12"
                stroke="#ffffff"
                strokeWidth="1.2"
                strokeOpacity="0.9"
              />
              {/* Outer Corner Scroll Curl */}
              <path
                d="M4 22 C1 12 6 3 16 3 C24 3 28 9 24 14 C21 17 16 16 16 12 C16 9 19 8 21 10"
                stroke="#ffffff"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M22 4 C12 1 3 6 3 16 C3 24 9 28 14 24 C17 21 16 16 12 16"
                stroke="#ffffff"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {/* Floral Leaf Accents */}
              <path
                d="M28 6 C33 1 40 2 42 6 C38 9 33 9 28 6 Z"
                fill="#ffffff"
              />
              <path
                d="M6 28 C1 33 2 40 6 42 C9 38 9 33 6 28 Z"
                fill="#ffffff"
              />
              <path
                d="M16 16 C22 14 27 18 25 24 C20 25 15 21 16 16 Z"
                fill="#ffffff"
                fillOpacity="0.9"
              />
              {/* Delicate scroll dots & curls */}
              <circle cx="46" cy="5.5" r="2" fill="#ffffff" />
              <circle cx="52" cy="7.5" r="1.4" fill="#ffffff" />
              <circle cx="5.5" cy="46" r="2" fill="#ffffff" />
              <circle cx="7.5" cy="52" r="1.4" fill="#ffffff" />
              <circle cx="8" cy="8" r="2.4" fill="#ffffff" />
            </svg>
          );

          const renderOrnateFrameSlot = (slotIdx: number) => (
            <div className="relative w-full h-full p-[7px] flex items-center justify-center">
              {/* Inner crisp white framed photo */}
              <div
                className="w-full h-full bg-white p-[3px] shadow-[0_8px_22px_rgba(0,0,0,0.42)] relative z-10"
              >
                <div className="w-full h-full overflow-hidden">
                  {renderSlot(slotIdx, 'w-full h-full')}
                </div>
              </div>

              {/* White thin outer perimeter line */}
              <div
                className="absolute inset-[5px] border border-white/90 pointer-events-none z-20"
                style={{ boxShadow: '0 0 6px rgba(0,0,0,0.35)' }}
              />

              {/* 4 Symmetric Baroque Filigree Corners */}
              {renderFiligreeCorner('top-0 left-0', 'none')}
              {renderFiligreeCorner('top-0 right-0', 'scaleX(-1)')}
              {renderFiligreeCorner('bottom-0 left-0', 'scaleY(-1)')}
              {renderFiligreeCorner('bottom-0 right-0', 'scale(-1, -1)')}

              {/* Top & Bottom Center Filigree Crests */}
              <svg
                viewBox="0 0 60 16"
                fill="none"
                className="absolute top-[0px] left-1/2 -translate-x-1/2 w-[48px] h-[14px] z-30 pointer-events-none"
                style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.45))' }}
              >
                <path d="M4 9 C12 2, 22 2, 30 8 C38 2, 48 2, 56 9" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="30" cy="6" r="2.6" fill="#ffffff" />
                <circle cx="16" cy="5.5" r="1.5" fill="#ffffff" />
                <circle cx="44" cy="5.5" r="1.5" fill="#ffffff" />
              </svg>
              <svg
                viewBox="0 0 60 16"
                fill="none"
                className="absolute bottom-[0px] left-1/2 -translate-x-1/2 w-[48px] h-[14px] z-30 pointer-events-none"
                style={{ transform: 'scaleY(-1)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.45))' }}
              >
                <path d="M4 9 C12 2, 22 2, 30 8 C38 2, 48 2, 56 9" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="30" cy="6" r="2.6" fill="#ffffff" />
                <circle cx="16" cy="5.5" r="1.5" fill="#ffffff" />
                <circle cx="44" cy="5.5" r="1.5" fill="#ffffff" />
              </svg>

              {/* Left & Right Center Filigree Scrolls */}
              <svg
                viewBox="0 0 16 60"
                fill="none"
                className="absolute left-[0px] top-1/2 -translate-y-1/2 w-[14px] h-[48px] z-30 pointer-events-none"
                style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.45))' }}
              >
                <path d="M9 4 C2 12, 2 22, 8 30 C2 38, 2 48, 9 56" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="6" cy="30" r="2.6" fill="#ffffff" />
                <circle cx="5.5" cy="16" r="1.5" fill="#ffffff" />
                <circle cx="5.5" cy="44" r="1.5" fill="#ffffff" />
              </svg>
              <svg
                viewBox="0 0 16 60"
                fill="none"
                className="absolute right-[0px] top-1/2 -translate-y-1/2 w-[14px] h-[48px] z-30 pointer-events-none"
                style={{ transform: 'scaleX(-1)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.45))' }}
              >
                <path d="M9 4 C2 12, 2 22, 8 30 C2 38, 2 48, 9 56" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="6" cy="30" r="2.6" fill="#ffffff" />
                <circle cx="5.5" cy="16" r="1.5" fill="#ffffff" />
                <circle cx="5.5" cy="44" r="1.5" fill="#ffffff" />
              </svg>
            </div>
          );

          return (
            <div
              className="w-full h-full relative overflow-hidden"
              style={{ backgroundColor: baseHex }}
            >
              {/* Top Large Full-Bleed Hero Photo (Slot 0) */}
              <div className="absolute top-0 inset-x-0 h-[75%] z-0">
                {renderSlot(0, 'w-full h-full')}

                {/* Smooth Crimson Gradient Transition into Bottom Band */}
                <div
                  className="absolute inset-x-0 bottom-0 h-[46%] pointer-events-none z-10"
                  style={{
                    background: `linear-gradient(to bottom, rgba(${r},${g},${b},0) 0%, rgba(${r},${g},${b},0.22) 32%, rgba(${r},${g},${b},0.72) 68%, rgba(${r},${g},${b},0.98) 92%, ${baseHex} 100%)`,
                  }}
                />
              </div>

              {/* Middle Row: 3 Ornate White Filigree Framed Photos (Slots 1, 2, 3) */}
              <div
                className="absolute inset-x-[3.5%] top-[51.5%] h-[25.5%] z-20 grid grid-cols-3 gap-2.5"
              >
                {renderOrnateFrameSlot(1)}
                {renderOrnateFrameSlot(2)}
                {renderOrnateFrameSlot(3)}
              </div>

              {/* Bottom Royal Crimson Typography Block */}
              {textConfig.showText !== false && (
                <div
                  className="absolute inset-x-0 bottom-0 h-[22.5%] z-20 flex flex-col items-center justify-center text-center px-6 pb-2 pointer-events-none select-none"
                >
                  {/* Wedding Day Airy Script */}
                  <div
                    style={{
                      fontFamily: textConfig.taglineFont === 'Montserrat'
                        ? "'Alex Brush', 'Great Vibes', cursive"
                        : textConfig.taglineFont,
                      color: '#ffffff',
                      fontSize: '50px',
                      lineHeight: 1.05,
                      letterSpacing: '0.07em',
                      textShadow: '0 2px 8px rgba(0,0,0,0.28)',
                    }}
                    className="font-normal"
                  >
                    {!textConfig.tagline || textConfig.tagline.toUpperCase() === 'SAVE THE DATE'
                      ? 'Wedding Day'
                      : textConfig.tagline}
                  </div>

                  {/* Couple Names in Vietnamese-friendly Romantic Script */}
                  <div
                    style={{
                      fontFamily: textConfig.namesFont === 'Bodoni Moda'
                        ? "'Great Vibes', 'Dancing Script', cursive"
                        : textConfig.namesFont,
                      color: '#ffffff',
                      fontSize: '28px',
                      lineHeight: 1.2,
                      textShadow: '0 1px 6px rgba(0,0,0,0.25)',
                    }}
                    className="font-normal mt-0.5"
                  >
                    {textConfig.groomName} {textConfig.connector === 'and' ? '&' : (textConfig.connector || '&')} {textConfig.brideName}
                  </div>

                  {/* Clean Spaced Date */}
                  {textConfig.dateText && (
                    <div
                      style={{
                        fontFamily: textConfig.subtextFont || 'Plus Jakarta Sans, Montserrat, sans-serif',
                        color: 'rgba(255,255,255,0.92)',
                        fontSize: '13px',
                        letterSpacing: '0.16em',
                      }}
                      className="font-normal mt-1.5"
                    >
                      {textConfig.dateText.replace(/\n/g, '.')}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Mẫu 15: Standee 80x180 Sweet Moments */}
        {templateId === 'standee-sweet-8' && (
          <div className="w-full h-full flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top Typography: SWEET MOMENTS */}
            <div className="w-full flex flex-col items-center justify-center py-2 text-center select-none shrink-0">
              <div className="flex items-center justify-center">
                <span
                  style={{
                    fontFamily: 'Great Vibes, cursive',
                    color: textConfig.taglineColor || '#92400e',
                  }}
                  className="text-4xl sm:text-5xl leading-none mr-1"
                >
                  S
                </span>
                <span
                  style={{
                    fontFamily: textConfig.namesFont || 'Bodoni Moda, serif',
                    color: textConfig.taglineColor || '#1c1917',
                    letterSpacing: '0.22em',
                  }}
                  className="text-lg sm:text-xl font-normal tracking-[0.22em] translate-y-0.5"
                >
                  WEET
                </span>
              </div>
              <div
                style={{
                  fontFamily: textConfig.taglineFont || 'Bodoni Moda, serif',
                  color: textConfig.taglineColor || '#1c1917',
                  letterSpacing: '0.35em',
                }}
                className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.35em] mt-0.5"
              >
                {textConfig.tagline && textConfig.tagline !== 'SAVE THE DATE' ? textConfig.tagline : 'MOMENTS'}
              </div>
            </div>

            {/* Top Featured Hero Photo */}
            <div className="w-full h-[29%] min-h-0">
              {renderSlot(0, 'w-full h-full')}
            </div>

            {/* Bottom Multi-Photo Garden Collage */}
            <div className="w-full flex-1 min-h-0 flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
              {/* Row 1: Left 44% vertical couple, Right 56% (2 stacked photos) */}
              <div className="w-full h-[33%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-[44%] h-full min-h-0">{renderSlot(1, 'w-full h-full')}</div>
                <div className="w-[56%] h-full min-h-0 flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
                  <div className="w-full h-1/2 min-h-0">{renderSlot(2, 'w-full h-full')}</div>
                  <div className="w-full h-1/2 min-h-0">{renderSlot(3, 'w-full h-full')}</div>
                </div>
              </div>

              {/* Row 2: Left 58% garden scene, Right 42% standing couple */}
              <div className="w-full h-[33%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-[58%] h-full min-h-0">{renderSlot(4, 'w-full h-full')}</div>
                <div className="w-[42%] h-full min-h-0">{renderSlot(5, 'w-full h-full')}</div>
              </div>

              {/* Row 3: Left 45% solo groom, Right 55% solo bride */}
              <div className="w-full h-[34%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-[45%] h-full min-h-0">{renderSlot(6, 'w-full h-full')}</div>
                <div className="w-[55%] h-full min-h-0">{renderSlot(7, 'w-full h-full')}</div>
              </div>
            </div>
          </div>
        )}

        {/* Mẫu 16: Standee 80x180 Editorial Save The Date */}
        {templateId === 'standee-editorial-4' && (
          <div className="w-full h-full flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top Typography: SAVE THE DATE & DATE */}
            <div className="w-full flex flex-col items-center justify-center py-2.5 text-center select-none shrink-0">
              <div
                style={{
                  fontFamily: textConfig.taglineFont || 'Bodoni Moda, serif',
                  color: textConfig.taglineColor || '#1c1917',
                  letterSpacing: '0.22em',
                }}
                className="text-xl sm:text-2xl font-normal tracking-[0.22em] uppercase"
              >
                {textConfig.tagline || 'SAVE THE DATE'}
              </div>
              <div
                style={{
                  fontFamily: textConfig.dateFont || 'Bodoni Moda, serif',
                  color: textConfig.dateColor || '#292524',
                  letterSpacing: '0.25em',
                }}
                className="text-xs sm:text-sm font-medium tracking-[0.25em] mt-1.5"
              >
                {textConfig.dateText ? textConfig.dateText.replace(/\./g, ' - ').replace(/\n/g, ' - ') : '30 - 06 - 2026'}
              </div>
            </div>

            {/* Photo 0 (Top Horizontal) */}
            <div className="w-full h-[25%] min-h-0">
              {renderSlot(0, 'w-full h-full')}
            </div>

            {/* Middle Editorial 2-Column Section (Groom + Photo 1, Photo 2 + Bride) */}
            <div className="w-full h-[34%] min-h-0 flex" style={{ gap: `${posterSettings.gap}px` }}>
              {/* Left Column: Groom label on top, Photo 1 below */}
              <div className="w-1/2 h-full min-h-0 flex flex-col justify-between" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="flex flex-col justify-center px-2 py-1 select-none">
                  <span
                    style={{
                      fontFamily: 'Great Vibes, cursive',
                      color: '#44403c',
                    }}
                    className="text-3xl sm:text-4xl italic leading-none"
                  >
                    Groom
                  </span>
                  <span
                    style={{
                      fontFamily: textConfig.namesFont || 'Bodoni Moda, serif',
                      color: textConfig.namesColor || '#1c1917',
                      letterSpacing: '0.15em',
                    }}
                    className="text-xs sm:text-sm font-semibold uppercase tracking-[0.15em] mt-1"
                  >
                    {textConfig.groomName || 'HOÀNG ANH'}
                  </span>
                </div>
                <div className="w-full flex-1 min-h-0">
                  {renderSlot(1, 'w-full h-full')}
                </div>
              </div>

              {/* Right Column: Photo 2 on top, Bride label below */}
              <div className="w-1/2 h-full min-h-0 flex flex-col justify-between" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-full flex-1 min-h-0">
                  {renderSlot(2, 'w-full h-full')}
                </div>
                <div className="flex flex-col justify-center px-2 py-1 select-none">
                  <span
                    style={{
                      fontFamily: 'Great Vibes, cursive',
                      color: '#44403c',
                    }}
                    className="text-3xl sm:text-4xl italic leading-none"
                  >
                    Bride
                  </span>
                  <span
                    style={{
                      fontFamily: textConfig.namesFont || 'Bodoni Moda, serif',
                      color: textConfig.namesColor || '#1c1917',
                      letterSpacing: '0.15em',
                    }}
                    className="text-xs sm:text-sm font-semibold uppercase tracking-[0.15em] mt-1"
                  >
                    {textConfig.brideName || 'THU HÀ'}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Hero Photo (Slot 3) */}
            <div className="w-full flex-1 min-h-0">
              {renderSlot(3, 'w-full h-full')}
            </div>
          </div>
        )}

        {/* Mẫu 17: Standee 80x180 Arch Frame Vows */}
        {templateId === 'standee-arch-3' && (
          <div className="w-full h-full flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top Header Row: save the date & date */}
            <div className="w-full flex items-baseline justify-between px-3 pt-2 pb-1 select-none shrink-0">
              <div
                style={{
                  fontFamily: textConfig.taglineFont || 'Great Vibes, cursive',
                  color: textConfig.taglineColor || '#1c1917',
                }}
                className="text-3xl sm:text-4xl lowercase"
              >
                {textConfig.tagline ? textConfig.tagline.toLowerCase() : 'save the date'}
              </div>
              <div
                style={{
                  fontFamily: textConfig.dateFont || 'Bodoni Moda, serif',
                  color: textConfig.dateColor || '#1c1917',
                  letterSpacing: '0.2em',
                }}
                className="text-xs sm:text-sm font-medium tracking-[0.2em]"
              >
                {textConfig.dateText ? textConfig.dateText.replace(/\n/g, '.') : '30.04.2026'}
              </div>
            </div>

            {/* Arch Photo Hero Frame */}
            <div className="w-full h-[42%] min-h-0 flex items-center justify-center px-2 py-1">
              <div className="w-[88%] h-full rounded-t-full border border-stone-300/80 p-2 sm:p-2.5 flex items-center justify-center">
                <div className="w-full h-full rounded-t-full overflow-hidden">
                  {renderSlot(0, 'w-full h-full rounded-t-full')}
                </div>
              </div>
            </div>

            {/* Handwritten Romance Quote / Vow */}
            <div className="w-full flex flex-col items-center justify-center px-4 py-2 text-center select-none shrink-0">
              <p
                style={{
                  fontFamily: textConfig.subtextFont || 'Dancing Script, cursive',
                  color: textConfig.subtextColor || '#292524',
                  lineHeight: 1.5,
                }}
                className="text-sm sm:text-base max-w-[94%] mx-auto font-medium"
              >
                {textConfig.subtext ||
                  'Từ khoảnh khắc nhìn thấy nhau, chúng mình tin vào một tình yêu an yên và bền vững cùng trưởng thành gìn giữ bình yên và dựng xây một mái nhà trọn vẹn'}
              </p>
            </div>

            {/* Bottom 2 Stacked Horizontal Photos */}
            <div className="w-full flex-1 min-h-0 flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-full flex-1 min-h-0">
                {renderSlot(1, 'w-full h-full')}
              </div>
              <div className="w-full flex-1 min-h-0">
                {renderSlot(2, 'w-full h-full')}
              </div>
            </div>
          </div>
        )}

        {/* Mẫu 19: Standee 80x180 Love Story */}
        {templateId === 'standee-love-story-5' && (
          <div className="w-full h-full flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Row 1 */}
            <div className="w-full h-[37%] flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-[45%] h-full flex flex-col justify-between shrink-0">
                <div className="w-full flex flex-col pt-3 pl-2 select-none">
                  <div
                    style={{
                      fontFamily: textConfig.taglineFont || 'Bodoni Moda, serif',
                      color: textConfig.taglineColor || '#7d3840',
                      lineHeight: 1.1,
                    }}
                    className="text-4xl sm:text-5xl uppercase font-serif"
                  >
                    LOVE<br/>STORY
                  </div>
                  <div className="w-[80%] h-px bg-[#7d3840] opacity-40 my-3"></div>
                  <div
                    style={{
                      fontFamily: textConfig.namesFont || 'Bodoni Moda, serif',
                      color: textConfig.namesColor || '#7d3840',
                      letterSpacing: '0.1em',
                    }}
                    className="text-[10px] sm:text-xs font-semibold uppercase pr-2"
                  >
                    {`${textConfig.groomName || 'HOÀNG ANH'} ${textConfig.connector || '&'} ${textConfig.brideName || 'THU UYÊN'}`}
                  </div>
                </div>
                <div className="w-full h-[60%] min-h-0">
                  {renderSlot(0, 'w-full h-full')}
                </div>
              </div>
              <div className="w-[55%] h-full min-h-0">
                {renderSlot(1, 'w-full h-full')}
              </div>
            </div>
            
            {/* Row 2 */}
            <div className="w-full h-[28%] flex items-center bg-white" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-[85%] h-full min-h-0">
                {renderSlot(2, 'w-full h-full')}
              </div>
              <div className="w-[15%] h-full flex items-center justify-center shrink-0">
                <div
                  style={{
                    fontFamily: textConfig.dateFont || 'Bodoni Moda, serif',
                    color: textConfig.taglineColor || '#7d3840',
                    letterSpacing: '0.3em',
                    writingMode: 'vertical-rl',
                    transform: 'rotate(180deg)'
                  }}
                  className="text-xs sm:text-sm font-semibold uppercase whitespace-nowrap"
                >
                  EST. {textConfig.dateText?.split(/[-/.\n\s]+/)[2] || '2026'}
                </div>
              </div>
            </div>

            {/* Row 3 */}
            <div className="w-full h-[35%] flex" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="w-[45%] h-full flex flex-col justify-end min-h-0 pb-1 pl-1">
                <div className="w-full h-[65%] min-h-0">
                  {renderSlot(3, 'w-full h-full')}
                </div>
              </div>
              <div className="w-[55%] h-full min-h-0">
                {renderSlot(4, 'w-full h-full')}
              </div>
            </div>
          </div>
        )}

        {/* Mẫu 20: Standee 80x180 Welcome Stacked */}
        {templateId === 'standee-welcome-stacked-3' && (
          <div className="w-full h-full flex flex-col bg-white overflow-hidden" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top Typography */}
            <div className="w-full h-[32%] flex flex-col items-center justify-center pt-2 sm:pt-4 select-none shrink-0 text-center">
              <div
                style={{
                  fontFamily: textConfig.taglineFont || 'Plus Jakarta Sans, sans-serif',
                  color: textConfig.taglineColor || '#1c1917',
                  letterSpacing: '0.15em',
                  lineHeight: 1.4,
                }}
                className="text-[9px] sm:text-[11px] font-bold uppercase mb-2"
              >
                WELCOME TO<br/>THE WEDDING OF
              </div>
              
              <div className="w-6 h-[1px] bg-[#1c1917] mb-2"></div>

              <div
                style={{
                  fontFamily: textConfig.dateFont || 'Plus Jakarta Sans, sans-serif',
                  color: textConfig.dateColor || '#1c1917',
                  letterSpacing: '0.1em',
                }}
                className="text-[8px] sm:text-[10px] font-bold mb-3 sm:mb-4"
              >
                {textConfig.dateText ? textConfig.dateText.replace(/\n/g, ' - ') : '30 - 06 - 2026'}
              </div>

              <div
                style={{
                  fontFamily: textConfig.namesFont || 'Playfair Display, serif',
                  color: textConfig.namesColor || '#1c1917',
                  lineHeight: 1,
                }}
                className="text-3xl sm:text-4xl font-normal uppercase"
              >
                {textConfig.groomName || 'HOÀNG ANH'}
              </div>
              <div
                style={{
                  fontFamily: textConfig.connectorFont || 'Playfair Display, serif',
                  color: textConfig.namesColor || '#1c1917',
                  lineHeight: 1,
                }}
                className="text-lg sm:text-xl my-1.5 sm:my-2 italic"
              >
                {textConfig.connector || '*'}
              </div>
              <div
                style={{
                  fontFamily: textConfig.namesFont || 'Playfair Display, serif',
                  color: textConfig.namesColor || '#1c1917',
                  lineHeight: 1,
                }}
                className="text-3xl sm:text-4xl font-normal uppercase"
              >
                {textConfig.brideName || 'HÀ VY'}
              </div>
            </div>

            {/* 3 Stacked Photos */}
            <div className="w-full flex-1 flex flex-col px-4 pb-4 sm:px-6 sm:pb-6 pt-1 sm:pt-2 min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="flex-1 min-h-0 w-full">
                {renderSlot(0, 'w-full h-full')}
              </div>
              <div className="flex-1 min-h-0 w-full">
                {renderSlot(1, 'w-full h-full')}
              </div>
              <div className="flex-1 min-h-0 w-full">
                {renderSlot(2, 'w-full h-full')}
              </div>
            </div>
          </div>
        )}

        {/* Mẫu 21: Standee 80x180 Welcome Grid */}
        {templateId === 'standee-welcome-grid-6' && (
          <div className="w-full h-full flex flex-col p-4 bg-white" style={{ gap: `${posterSettings.gap}px` }}>
            {/* Top Typography */}
            <div className="w-full flex flex-col items-center justify-center py-6 select-none shrink-0">
              <div
                style={{
                  fontFamily: textConfig.namesFont || 'Playfair Display, serif',
                  color: textConfig.namesColor || '#1c1917',
                  lineHeight: 1.1,
                }}
                className="text-[4rem] sm:text-[4.5rem] font-normal"
              >
                Welcome
              </div>
              <div
                style={{
                  fontFamily: textConfig.taglineFont || 'Bodoni Moda, serif',
                  color: textConfig.taglineColor || '#44403c',
                  letterSpacing: '0.2em',
                }}
                className="text-[9px] sm:text-[10px] font-medium tracking-[0.2em] uppercase mb-4 mt-1"
              >
                TO THE WEDDING OF
              </div>
              <div className="w-[85%] h-[1px] bg-stone-300 mb-4"></div>
              <div
                style={{
                  fontFamily: textConfig.subtextFont || 'Bodoni Moda, serif',
                  color: textConfig.subtextColor || '#1c1917',
                  letterSpacing: '0.05em',
                }}
                className="text-sm sm:text-base font-bold uppercase"
              >
                {`${textConfig.groomName || 'ĐỨC TUẤN'} ${textConfig.connector || '&'} ${textConfig.brideName || 'MINH THU'}`}
              </div>
              <div
                style={{
                  fontFamily: textConfig.dateFont || 'Bodoni Moda, serif',
                  color: textConfig.dateColor || '#44403c',
                  letterSpacing: '0.15em',
                }}
                className="text-sm sm:text-[15px] font-semibold tracking-[0.15em] mt-2"
              >
                {textConfig.dateText ? textConfig.dateText.replace(/\n/g, ' - ') : '20 - 10 - 2026'}
              </div>
            </div>

            {/* Grid 2x3 */}
            <div className="w-full flex-1 min-h-0 flex flex-col" style={{ gap: `${posterSettings.gap}px` }}>
              <div className="flex-1 flex min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-1/2 h-full min-h-0">{renderSlot(0, 'w-full h-full')}</div>
                <div className="w-1/2 h-full min-h-0">{renderSlot(1, 'w-full h-full')}</div>
              </div>
              <div className="flex-1 flex min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-1/2 h-full min-h-0">{renderSlot(2, 'w-full h-full')}</div>
                <div className="w-1/2 h-full min-h-0">{renderSlot(3, 'w-full h-full')}</div>
              </div>
              <div className="flex-1 flex min-h-0" style={{ gap: `${posterSettings.gap}px` }}>
                <div className="w-1/2 h-full min-h-0">{renderSlot(4, 'w-full h-full')}</div>
                <div className="w-1/2 h-full min-h-0">{renderSlot(5, 'w-full h-full')}</div>
              </div>
            </div>
            <div className="h-4 w-full shrink-0"></div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};
