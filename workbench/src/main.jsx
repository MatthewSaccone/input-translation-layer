import React, {lazy,Suspense,useEffect,useState} from "react";
import { createRoot } from "react-dom/client";
import {GuestHome} from "./GuestHome";
import "./styles.css";
import {LocaleProvider,useLocale} from "./i18n";
import {RepositoryProvider,useRepositoryAuth} from "./Repository";
import {applyTheme,initialTheme} from "./theme";
import {isComputeCanadaRoute,nativeCluster} from "./ComputeCanadaPanel";
import "./theme-light.css";

applyTheme(initialTheme());
const AuthenticatedApp=lazy(()=>import('./App.jsx').then(module=>({default:module.App})));
const DesktopSettings=lazy(()=>import('./ModelSettings.jsx').then(module=>({default:module.SettingsPage})));
function Gate() {
  const {t}=useLocale();
  const {status}=useRepositoryAuth();
  const [path,setPath]=useState(()=>location.hash.slice(1));
  useEffect(()=>{
    if (!nativeCluster || status==='authenticated') return;
    const update=()=>setPath(location.hash.slice(1));
    update();
    window.addEventListener('hashchange',update);
    return ()=>window.removeEventListener('hashchange',update);
  },[status]);
  if(status!=='authenticated') {
    if (nativeCluster&&isComputeCanadaRoute(path)) return <Suspense fallback={<div role="status">{t('Loading…')}</div>}>
      <main className="desktop-guest-settings"><DesktopSettings path={path} clusterAvailable signedIn={false}/></main>
    </Suspense>;
    return <GuestHome/>;
  }
  return <Suspense fallback={<div role="status">{t('Loading…')}</div>}><AuthenticatedApp/></Suspense>;
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <LocaleProvider><RepositoryProvider><Gate /></RepositoryProvider></LocaleProvider>
  </React.StrictMode>,
);
