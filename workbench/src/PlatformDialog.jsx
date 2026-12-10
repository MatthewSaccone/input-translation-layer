import React, {useId, useLayoutEffect, useRef} from 'react';
import {PlatformIcon} from './PlatformIcon';
import {useLocale} from './i18n';
import './platform-dialog.css';

export function PlatformDialog({title, description, icon, size = 'medium', className = '',
  actions, onClose, dismissOnBackdrop = true, closeDisabled = false, children}) {
  const {t} = useLocale();
  const dialog = useRef(null);
  const heading = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    (element.querySelector('[data-dialog-focus]') ?? heading.current).focus({preventScroll:true});
    return () => element.close();
  }, []);

  function close() {
    if (!closeDisabled) onClose();
  }

  return <dialog className={`platform-dialog ${className}`} data-size={size} ref={dialog}
    aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
    onCancel={event => {event.preventDefault();close();}}
    onClick={event => {if (dismissOnBackdrop && event.target === event.currentTarget) close();}}>
    <div className="platform-dialog-frame">
      <header className="platform-dialog-header">
        {icon && <span className="platform-dialog-icon" aria-hidden="true"><PlatformIcon name={icon} size={21}/></span>}
        <div className="platform-dialog-heading">
          <h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2>
          {description && <p id={descriptionId}>{description}</p>}
        </div>
        <button type="button" className="platform-dialog-close" aria-label={t('Close dialog')}
          title={t('Close dialog')} onClick={close} disabled={closeDisabled}><PlatformIcon name="X" size={18}/></button>
      </header>
      <div className="platform-dialog-body">{children}</div>
      {actions && <footer className="platform-dialog-actions">{actions}</footer>}
    </div>
  </dialog>;
}
