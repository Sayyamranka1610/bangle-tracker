/** Shown instead of a broken picture for a photo that only exists on another device. */
export default function DevicePhotoTile({ className = 'w-[100px] h-[100px]', compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div aria-label="Photo is on another device" title="This photo was never uploaded to the cloud. Run 'Migrate Images' in the old app, on the device that took it."
      className={`${className} flex-shrink-0 rounded-lg border-[1.5px] border-dashed border-[#EBCB94] bg-[#FAEEDA] text-[#854F0B] flex flex-col items-center justify-center text-center p-1 text-[10px] leading-tight`}>
      <span className="text-sm">📵</span>
      {!compact && 'Photo is on another device'}
    </div>
  );
}
