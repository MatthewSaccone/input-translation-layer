import React, {useEffect, useRef, useState} from 'react';
import {load3DMol} from './structureRuntime';
import {useLocale} from './i18n';

export function StructureScene({data, format, draw, onError}) {
  const {t} = useLocale();
  const host = useRef(null);
  const [viewer, setViewer] = useState(null);
  useEffect(() => {
    const element = host.current;
    let active = true, current, observer;
    setViewer(null);
    load3DMol().then(lib => {
      if (!active) return;
      current = lib.createViewer(element, {backgroundColor: '#0b1922', antialias: true});
      current.addModel(data, format, {keepH: true});
      observer = new ResizeObserver(() => {current.resize(); current.render();});
      observer.observe(element);
      setViewer(current);
    }).catch(() => {
      if (active) onError('3D display is unavailable. Check WebGL support in your browser.');
    });
    return () => {
      active = false;
      observer?.disconnect();
      if (current) {current.clear(); current.getRenderer().dispose?.();}
      element.replaceChildren();
    };
  }, [data, format, onError]);
  useEffect(() => {
    if (viewer) {
      try {draw(viewer); viewer.render();}
      catch {onError('3D display is unavailable. Check WebGL support in your browser.');}
    }
  }, [viewer, draw, onError]);
  return <div className="structure-webgl" ref={host} role="img"
    aria-label={t('Interactive 3D structure: drag to rotate, scroll to zoom')}/>;
}
