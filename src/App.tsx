import { useState, useRef, useEffect } from 'react';
import {
  FrameSlot,
  PosterSettings,
  TemplateId,
  TextConfig,
} from './types';
import {
  DEFAULT_POSTER_SETTINGS,
  DEFAULT_TEXT_CONFIG,
  SAMPLE_WEDDING_PHOTOS,
  TEMPLATES,
} from './data/constants';
import { Navbar } from './components/Navbar';
import { PosterCanvas } from './components/PosterCanvas';
import { EditorSidebar } from './components/EditorSidebar';
import { PhotoCropModal } from './components/PhotoCropModal';
import { BatchUploadModal } from './components/BatchUploadModal';
import { OrderPrintModal } from './components/OrderPrintModal';
import { AIBackgroundModal } from './components/AIBackgroundModal';
import { toJpeg } from 'html-to-image';
import { setDpiInJpegDataUrl } from './utils/imageUtils';
import { getEmbeddedFontCSS, prefetchCommonFonts } from './utils/fontEmbedder';

export default function App() {
  const [templateId, setTemplateId] = useState<TemplateId>('classic-10');
  const [textConfig, setTextConfig] = useState<TextConfig>(DEFAULT_TEXT_CONFIG);
  const [posterSettings, setPosterSettings] = useState<PosterSettings>(DEFAULT_POSTER_SETTINGS);

  // Initialize slots
  const [slots, setSlots] = useState<FrameSlot[]>(() => {
    return Array.from({ length: 10 }, (_, i) => ({
      id: `slot-${i}`,
      imageUri: SAMPLE_WEDDING_PHOTOS[i] || null,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      filter: 'none',
      rotation: 0,
    }));
  });

  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [editingSlot, setEditingSlot] = useState<{ slot: FrameSlot; index: number } | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Modals
  const [isBatchUploadOpen, setIsBatchUploadOpen] = useState(false);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [isAIBackgroundOpen, setIsAIBackgroundOpen] = useState(false);
  const [aiTargetSlotIndex, setAiTargetSlotIndex] = useState(0);
  const [aiInitialTemplateId, setAiInitialTemplateId] = useState<string | undefined>(undefined);

  const handleOpenAIBackground = (_slotIndex: number = 0, templateId?: string) => {
    // Tự động set layout số 1 (loại 1 ảnh full)
    handleTemplateChange('ai-full-frame');
    setActiveSlotIndex(0);
    setAiTargetSlotIndex(0);
    setAiInitialTemplateId(templateId);
    setIsAIBackgroundOpen(true);
  };

  const posterRef = useRef<HTMLDivElement>(null);

  // Pre-warm Google Fonts cache for instant, 100% accurate font export
  useEffect(() => {
    prefetchCommonFonts();
  }, []);

  // Adjust slot count and auto-sync aspect ratio when template changes
  const handleTemplateChange = (newTemplateId: TemplateId) => {
    setTemplateId(newTemplateId);
    const selectedTemplate = TEMPLATES.find((t) => t.id === newTemplateId);
    const targetCount = selectedTemplate ? selectedTemplate.slotCount : 10;

    if (newTemplateId === 'ai-full-frame') {
      setPosterSettings((prev) => ({
        ...prev,
        aspectRatio: '2:3',
        outerMargin: 0,
        gap: 0,
      }));
    } else if (newTemplateId === 'album-royal-red-4') {
      setPosterSettings((prev) => ({
        ...prev,
        aspectRatio: '22:30',
        outerMargin: 0,
        gap: 0,
        blockBgColor: '#780810',
      }));
    } else if (newTemplateId === 'album-grid-4-overlay') {
      setPosterSettings((prev) => ({
        ...prev,
        aspectRatio: '22:30',
        outerMargin: prev.outerMargin === 0 ? 16 : prev.outerMargin,
        gap: 0,
      }));
    } else {
      setPosterSettings((prev) => ({
        ...prev,
        aspectRatio: selectedTemplate?.aspectRatio || prev.aspectRatio,
        outerMargin: prev.outerMargin === 0 ? 16 : prev.outerMargin,
        gap: prev.gap === 0 ? 6 : prev.gap,
        ...(newTemplateId === 'magazine-8' && prev.blockBgColor === '#780810'
          ? { blockBgColor: '#8b988f' }
          : {}),
      }));
    }

    setSlots((prev) => {
      if (prev.length === targetCount) return prev;
      if (prev.length < targetCount) {
        const added = Array.from({ length: targetCount - prev.length }, (_, i) => ({
          id: `slot-${prev.length + i}`,
          imageUri: SAMPLE_WEDDING_PHOTOS[(prev.length + i) % SAMPLE_WEDDING_PHOTOS.length] || null,
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
          filter: 'none',
          rotation: 0,
        }));
        return [...prev, ...added];
      }
      return prev.slice(0, targetCount);
    });
  };

  // Single Slot Image Update
  const handleSlotImageChange = (index: number, imageUri: string) => {
    setSlots((prev) => {
      const updated = [...prev];
      if (updated[index]) {
        updated[index] = {
          ...updated[index],
          imageUri,
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
        };
      }
      return updated;
    });
  };

  // Update Slot Configuration
  const handleUpdateSlot = (updatedSlot: FrameSlot) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === updatedSlot.id ? updatedSlot : s))
    );
    if (editingSlot && editingSlot.slot.id === updatedSlot.id) {
      setEditingSlot({ ...editingSlot, slot: updatedSlot });
    }
  };

  // Remove Photo from Slot
  const handleRemovePhoto = (slotId: string) => {
    setSlots((prev) =>
      prev.map((s) =>
        s.id === slotId
          ? { ...s, imageUri: null, zoom: 1, offsetX: 0, offsetY: 0, filter: 'none' }
          : s
      )
    );
  };

  // Batch Apply Uploaded Photos
  const handleApplyBatchPhotos = (images: string[]) => {
    setSlots((prev) => {
      const updated = [...prev];
      images.forEach((img, idx) => {
        if (idx < updated.length) {
          updated[idx] = {
            ...updated[idx],
            imageUri: img,
            zoom: 1,
            offsetX: 0,
            offsetY: 0,
          };
        }
      });
      return updated;
    });
  };

  // Standard 300 DPI Print Dimensions (7087 x 10630 for 60x90cm / 10630 x 7087 for 90x60cm landscape)
  const getPrintDimensions = (aspectRatio: string) => {
    switch (aspectRatio) {
      case '3:2': // 90 x 60 cm at 300 DPI (10630 x 7087 px)
        return { width: 10630, height: 7087 };
      case '2:3': // 60 x 90 cm at 300 DPI (7087 x 10630 px)
        return { width: 7087, height: 10630 };
      case '3:4': // 50 x 75 cm at 300 DPI
        return { width: 5906, height: 7874 };
      case '22:30': // 22 x 30 cm at 300 DPI
        return { width: 2598, height: 3543 };
      case '1:1': // 90 x 90 cm at 300 DPI
        return { width: 7087, height: 7087 };
      case '9:16': // 60 x 106 cm at 300 DPI
        return { width: 7087, height: 12600 };
      case '80:180': // 80 x 180 cm standee at 200 DPI (6299 x 14173 px)
        return { width: 6299, height: 14173 };
      default:
        return { width: 7087, height: 10630 };
    }
  };

  // Get Canvas Image Data URL for Order Email Submission & High-Res Export (High-Resolution 300DPI JPEG)
  const handleGetDesignDataUrl = async (options?: { forEmailOrder?: boolean }): Promise<string | null> => {
    if (!posterRef.current) return null;

    // Temporarily activate export mode and unselect any active slot to hide all UI controls and selection rings
    setActiveSlotIndex(null);
    setIsExporting(true);
    posterRef.current.classList.add('export-mode');

    // Filter to strictly exclude any UI action buttons, overlays or controls from the captured canvas
    const exportFilter = (node: Node) => {
      if (node instanceof HTMLElement) {
        if (
          node.dataset?.noExport === 'true' ||
          node.classList?.contains('no-export') ||
          node.getAttribute('data-no-export') === 'true'
        ) {
          return false;
        }
      }
      return true;
    };

    // Wait a brief tick for React state to re-render without editing controls
    await new Promise((resolve) => setTimeout(resolve, 60));

    try {
      const { width: targetWidth } = getPrintDimensions(posterSettings.aspectRatio);
      const baseWidth = posterSettings.aspectRatio === '3:2' ? 820 : posterSettings.aspectRatio === '80:180' ? 520 : 560;
      const elemWidth = posterRef.current.offsetWidth || baseWidth;
      const fullPixelRatio = targetWidth / elemWidth;

      // Get custom fonts embedded directly as base64 CSS to prevent font substitution fallback
      const fontEmbedCSS = await getEmbeddedFontCSS(posterRef.current, [
        textConfig.namesFont,
        textConfig.taglineFont,
        textConfig.dateFont,
        textConfig.connectorFont,
        textConfig.subtextFont,
      ]);

      // For email order submission, keep payload under Vercel's 4.5MB serverless request body limit
      // while still delivering a high-res ~2000-3000px 300DPI print file.
      // For direct VIP download, try full 300DPI first and step down if browser canvas hits GPU max size (which returns "data:,").
      const candidateRatios = options?.forEmailOrder
        ? [3.5, 2.5, 2, 1.5]
        : [fullPixelRatio, 6, 4, 3, 2];

      const maxBase64Length = options?.forEmailOrder ? 3.8 * 1024 * 1024 : Infinity;

      for (const ratio of candidateRatios) {
        try {
          const quality = options?.forEmailOrder && ratio >= 3 ? 0.86 : 0.92;
          const rawDataUrl = await toJpeg(posterRef.current, {
            pixelRatio: ratio,
            quality,
            backgroundColor: posterSettings.bgColor || '#ffffff',
            fontEmbedCSS,
            filter: exportFilter,
          });

          // Note: when canvas exceeds browser max area, canvas.toDataURL() returns "data:," without throwing!
          if (
            rawDataUrl &&
            rawDataUrl.startsWith('data:image/jpeg;base64,') &&
            rawDataUrl.length > 5000 &&
            rawDataUrl.length <= maxBase64Length
          ) {
            return setDpiInJpegDataUrl(rawDataUrl, 300);
          }
        } catch (tierErr) {
          console.warn(`Export at pixelRatio ${ratio} failed, trying next tier:`, tierErr);
        }
      }

      return null;
    } finally {
      // Restore UI controls and normal editing mode
      posterRef.current?.classList.remove('export-mode');
      setIsExporting(false);
    }
  };

  // Reset All to Default
  const handleResetAll = () => {
    if (confirm('Khôi phục lại thiết lập mặc định ban đầu?')) {
      setTemplateId('classic-10');
      setTextConfig(DEFAULT_TEXT_CONFIG);
      setPosterSettings(DEFAULT_POSTER_SETTINGS);
    }
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-stone-100 font-sans text-stone-900 selection:bg-sky-200 selection:text-sky-900">
      {/* Top Navbar */}
      <Navbar
        onOpenOrderModal={() => {
          setActiveSlotIndex(null);
          setIsOrderModalOpen(true);
        }}
        onResetAll={handleResetAll}
        onOpenBatchUpload={() => setIsBatchUploadOpen(true)}
      />

      {/* Main App Layout: Left Workspace + Right Control Panel */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Workspace Center Display */}
        <main className="flex-1 min-h-0 bg-stone-200/60 overflow-hidden p-2 sm:p-4 flex flex-col items-center justify-center">
          <div className="w-full flex-1 min-h-0 flex flex-col items-center justify-center">
            <PosterCanvas
              templateId={templateId}
              slots={slots}
              textConfig={textConfig}
              posterSettings={posterSettings}
              activeSlotIndex={activeSlotIndex}
              onSelectSlot={(index) => setActiveSlotIndex(index)}
              onSlotImageChange={handleSlotImageChange}
              onUpdateSlot={handleUpdateSlot}
              onOpenCropModal={(slot, index) => setEditingSlot({ slot, index })}
              onOpenAIBackground={handleOpenAIBackground}
              posterRef={posterRef}
              isExporting={isExporting}
            />

            <p className="text-xs text-stone-500 mt-2 shrink-0 text-center">
              💡 Kéo thả file ảnh trực tiếp vào từng ô, hoặc kéo di chuột trên ảnh để chỉnh vị trí lên/xuống/trái/phải.
            </p>
          </div>
        </main>


        {/* Right Editor Controls Sidebar */}
        <EditorSidebar
          templateId={templateId}
          onChangeTemplate={handleTemplateChange}
          textConfig={textConfig}
          onChangeTextConfig={setTextConfig}
          posterSettings={posterSettings}
          onChangePosterSettings={setPosterSettings}
          onOpenAIBackground={(tmplId) => {
            handleOpenAIBackground(0, tmplId);
          }}
        />
      </div>

      {/* Modals */}
      {editingSlot && (
        <PhotoCropModal
          slot={editingSlot.slot}
          slotIndex={editingSlot.index}
          onClose={() => setEditingSlot(null)}
          onUpdateSlot={handleUpdateSlot}
          onRemovePhoto={handleRemovePhoto}
          onOpenAIBackground={handleOpenAIBackground}
        />
      )}

      <BatchUploadModal
        isOpen={isBatchUploadOpen}
        onClose={() => setIsBatchUploadOpen(false)}
        onApplyPhotos={handleApplyBatchPhotos}
        currentSlotsCount={slots.length}
      />

      <OrderPrintModal
        isOpen={isOrderModalOpen}
        onClose={() => setIsOrderModalOpen(false)}
        textConfig={textConfig}
        posterSettings={posterSettings}
        templateId={templateId}
        onGetDesignDataUrl={handleGetDesignDataUrl}
      />

      <AIBackgroundModal
        isOpen={isAIBackgroundOpen}
        onClose={() => setIsAIBackgroundOpen(false)}
        slots={slots}
        initialSlotIndex={aiTargetSlotIndex}
        initialTemplateId={aiInitialTemplateId}
        onApplyImageToSlot={(idx, newImg) => handleSlotImageChange(idx, newImg)}
      />
    </div>
  );
}
