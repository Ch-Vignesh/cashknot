import { checkPassword, passwordStrength, STRENGTH_LABELS } from '../../domain/auth';
import { CheckIcon } from '../../ui/icons';
import styles from './auth.module.css';

interface PasswordRulesProps {
  password: string;
  id?: string;
}

/** Live checklist of the password rules, plus a three-step strength bar. */
export function PasswordRules({ password, id }: PasswordRulesProps) {
  const { rules } = checkPassword(password);
  const strength = passwordStrength(password);
  const filled = password === '' ? 0 : strength === 'weak' ? 1 : strength === 'okay' ? 2 : 3;

  return (
    <div className={styles.rules} id={id}>
      <ul className={styles.ruleList} aria-label="Password rules">
        {rules.map((rule) => (
          <li key={rule.id} className={rule.met ? styles.ruleMet : styles.ruleUnmet}>
            <span className={styles.ruleIcon} aria-hidden="true">
              {rule.met ? <CheckIcon size={12} /> : null}
            </span>
            <span>{rule.label}</span>
            <span className="visually-hidden">{rule.met ? ', done' : ', not yet'}</span>
          </li>
        ))}
      </ul>
      {password ? (
        <div className={styles.strength}>
          <div className={styles.strengthBar} data-strength={strength} aria-hidden="true">
            {[1, 2, 3].map((step) => (
              <span key={step} className={step <= filled ? styles.strengthOn : undefined} />
            ))}
          </div>
          <p className={styles.strengthLabel}>
            Strength: <strong>{STRENGTH_LABELS[strength]}</strong>
          </p>
        </div>
      ) : null}
    </div>
  );
}
