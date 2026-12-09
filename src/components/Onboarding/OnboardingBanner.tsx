import { CloseIcon } from '../icons/Icons';

interface OnboardingBannerProps {
  onDismiss: () => void;
}

const OnboardingBanner = ({ onDismiss }: OnboardingBannerProps) => (
  <div role="note" className="card relative rounded-card-mobile p-4 pr-10">
    <p className="text-value font-medium text-text-primary">Welcome to Array</p>
    <p className="mt-1 text-caption text-text-muted">
      Group bundles one site’s tabs. Group all does every site at once. Undo is always one click away.
    </p>
    <button type="button" className="btn-icon absolute right-2 top-2" onClick={onDismiss} aria-label="Dismiss welcome">
      <CloseIcon size={14} />
    </button>
  </div>
);

export default OnboardingBanner;
