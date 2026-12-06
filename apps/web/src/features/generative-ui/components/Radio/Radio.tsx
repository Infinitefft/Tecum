import styles from '../Checkbox/Checkbox.module.css';

interface RadioProps {
  label: string;
  name: string;
  value: string;
  checked: boolean;
  onSelect: () => void;
}

export function Radio({ label, name, value, checked, onSelect }: RadioProps) {
  return (
    <label className={styles.option}>
      <input
        className={styles.input}
        type='radio'
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
      />
      <span className={styles.indicator} aria-hidden='true'>
        <svg viewBox='0 0 20 20' fill='none'>
          <path d='m5 10 3.25 3.25L15 6.5' />
        </svg>
      </span>
      <span className={styles.label}>{label}</span>
    </label>
  );
}
