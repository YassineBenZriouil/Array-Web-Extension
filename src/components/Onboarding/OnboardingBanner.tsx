import './OnboardingBanner.css';

interface OnboardingBannerProps {
  onDismiss: () => void;
}

const OnboardingBanner: React.FC<OnboardingBannerProps> = ({ onDismiss }) => (
  <div className="onboarding-banner" role="note">
    <p>
      <strong>Welcome to Array.</strong> "Group" bundles one site's tabs; "Group All" does every suggested
      group at once. Made a mistake? Undo is always one click away.
    </p>
    <button onClick={onDismiss}>Got it</button>
  </div>
);

export default OnboardingBanner;
