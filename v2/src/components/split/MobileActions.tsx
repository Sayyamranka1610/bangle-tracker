// On phones the current app hides the header buttons and shows this bar inside
// the open card instead (mobile-action-bar). Hidden on wider screens by the styles.

export interface CardAction {
  label: string;
  look: 'purple' | 'grey' | 'red';
  onClick: () => void;
}

const LOOK = {
  purple: { background: '#EEEDFE', color: '#534AB7', border: '1px solid #AFA9EC' },
  grey:   { background: '#EFEDF4', color: '#6b6478', border: '1px solid #D8D4E6' },
  red:    { background: '#FCEBEB', color: '#A32D2D', border: '1px solid #F09595' },
};

export default function MobileActions({ actions }: { actions: CardAction[] }) {
  return (
    <div className="mobile-action-bar no-print" style={{ display: 'none' }}>
      {actions.map(a => <button key={a.label} onClick={a.onClick} style={LOOK[a.look]}>{a.label}</button>)}
    </div>
  );
}
