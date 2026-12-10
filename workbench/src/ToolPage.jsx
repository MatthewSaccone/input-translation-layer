import React from 'react';
import {useLocale} from './i18n';
import {applications} from './applicationCatalog';
import {ToolLayout} from './ToolLayout';
import {StructurePage} from './StructurePage';
import {SimilarityApp} from './SimilarityApp';
import {PropertiesTool,ConversionTool,SubstructureTool,DeduplicationTool} from './ChemTools';

// Every application opens inside the same frame: header, runtime badge, tool body.
const TOOLS={
 'molecule-render':{body:()=><StructurePage entry="molecule" lockKind exitTo="apps"/>},
 'protein-render':{engine:'3dmol',body:()=><StructurePage entry="protein" lockKind exitTo="apps"/>},
 'complex-render':{engine:'3dmol',body:()=><StructurePage entry="complex" lockKind exitTo="apps"/>},
 validation:{body:()=><StructurePage entry="validate" lockKind exitTo="apps"/>},
 builtin:{body:()=><StructurePage entry="catalog" exitTo="apps"/>},
 similarity:{body:()=><SimilarityApp embedded/>},
 properties:{body:()=><PropertiesTool/>},
 conversion:{body:()=><ConversionTool/>},
 substructure:{body:()=><SubstructureTool/>},
 deduplication:{body:()=><DeduplicationTool/>},
};

export function ToolPage({appId}){
 const {t}=useLocale();
 const tool=TOOLS[appId],app=applications.find(a=>a.id===appId);
 if(!tool||!app)return <div className="hub-page"><p className="structure-error" role="alert">{t('This tool was not found.')}</p></div>;
 return <ToolLayout key={appId} appId={appId} engine={tool.engine}>{tool.body()}</ToolLayout>;
}
