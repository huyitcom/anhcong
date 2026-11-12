import React from 'react';
import { X, Check } from 'lucide-react';
import { effectTemplates, EffectTemplate } from '../data/effectTemplates';

interface EffectPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedEffectId?: string;
  onSelectEffect: (effect: EffectTemplate) => void;
}

export const EffectPickerModal: React.FC<EffectPickerModalProps> = ({
  isOpen,
  onClose,
  selectedEffectId,
  onSelectEffect,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-stone-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header matching screenshot: "Chọn một hiệu ứng" + X */}
        <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-stone-200 bg-white">
          <h3 className="text-lg sm:text-xl font-bold text-stone-900">
            Chọn một hiệu ứng
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4-column Grid matching screenshot */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-white">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-5">
            {effectTemplates.map((effect) => {
              const isSelected = selectedEffectId === effect.id;
              return (
                <div
                  key={effect.id}
                  onClick={() => {
                    onSelectEffect(effect);
                    onClose();
                  }}
                  className="group cursor-pointer flex flex-col items-center"
                >
                  <div
                    className={`w-full aspect-[3/4] rounded-xl overflow-hidden border-2 transition relative bg-stone-100 ${
                      isSelected
                        ? 'border-blue-600 ring-2 ring-blue-400/50 shadow-md'
                        : 'border-blue-500 group-hover:border-blue-600 group-hover:shadow-md'
                    }`}
                  >
                    <img
                      src={effect.thumbnailUrl}
                      alt={effect.name_vn}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          'https://images.unsplash.com/photo-1519741497674-611481863552?w=500&auto=format&fit=crop&q=80';
                      }}
                    />
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-md">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                    )}
                  </div>
                  <span className="mt-2 text-xs sm:text-sm font-medium text-stone-900 text-center group-hover:text-blue-600 transition">
                    {effect.name_vn}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
