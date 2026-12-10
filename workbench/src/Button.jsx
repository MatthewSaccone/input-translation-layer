import React from 'react';
import {useLocale} from './i18n';
import {PlatformIcon} from './PlatformIcon';

export function Button({children, icon, primary = false, className = '', ...props}) {
  const {t} = useLocale();
  return <button className={`button ${primary ? 'primary' : ''} ${className}`} {...props}>
    {icon && <PlatformIcon name={icon} size={17}/>} {t(children)}
  </button>;
}
