import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router';
import { useEditor, type EditorTarget } from './editor';

interface EditorLinkProps {
  target: EditorTarget;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
}

/**
 * A link that opens the entry pop-up on the same page. Its address is the
 * stand-alone Add or Edit page, so Ctrl-click or "open in new tab" still works.
 */
export function EditorLink({ target, className, children, ...rest }: EditorLinkProps) {
  const { open } = useEditor();
  const href = target.entryId
    ? `/entries/${target.entryId}`
    : `/add${target.date ? `?date=${target.date}` : ''}`;

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    open(target);
  };

  return (
    <Link to={href} className={className} onClick={onClick} {...rest}>
      {children}
    </Link>
  );
}
