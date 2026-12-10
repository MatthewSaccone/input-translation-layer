// Original Image Gen artwork. Direction and state variants share the same
// generated shapes so the complete platform keeps one visual language.
const glyph=(name,options={})=>[{glyph:name,...options}];
const marked=(frame,mark,box={x:38,y:38,size:84})=>[{glyph:frame},{glyph:mark,...box}];

export const PLATFORM_ICONS={
 NavHome:glyph('nav-home-v3'),NavResources:glyph('nav-resources-v3'),
 NavRepository:glyph('nav-repository-v3'),NavBuild:glyph('nav-build-v3'),
 Compass:glyph('compass'),LayoutDashboard:glyph('dashboard-v2'),Tool:glyph('tool'),
 Target:glyph('target'),Filter:glyph('filter'),AlertTriangle:glyph('warning'),
 Refresh:glyph('refresh'),CircleX:marked('circle','close'),ArrowDown:glyph('arrow',{rotate:90}),
 DeviceFloppy:glyph('save'),FileImport:marked('file','download',{x:44,y:58,size:80}),
 Robot:glyph('robot'),Sitemap:glyph('workflow'),Home:glyph('home'),
 ChevronLeft:glyph('chevron',{rotate:180}),Copy:glyph('copy'),Check:glyph('check'),
 Dna2:glyph('dna'),ExternalLink:glyph('external-link'),Hourglass:glyph('hourglass'),
 LayersIntersect:glyph('layers'),Activity:glyph('activity'),ArrowRight:glyph('arrow'),
 ArrowUpRight:glyph('arrow',{rotate:-45}),Atom:glyph('molecule'),Book2:glyph('book'),
 Books:glyph('book'),Box:glyph('cube'),ChartBar:glyph('chart'),
 ChevronDown:glyph('chevron',{rotate:90}),ChevronRight:glyph('chevron'),Circle:glyph('circle'),
 CircleCheck:marked('circle','check'),CircleCheckFilled:marked('circle','check'),
 CircleDot:marked('circle','dot-v2',{x:60,y:60,size:40}),CloudUpload:glyph('upload'),
 Cpu:glyph('cpu'),Cube:glyph('cube'),Database:glyph('database'),
 DatabaseOff:marked('database','close',{x:100,y:100,size:58}),DeviceDesktop:glyph('desktop'),
 Dots:glyph('dots'),Download:glyph('download'),File:glyph('file'),
 FileCode:marked('file','code',{x:42,y:58,size:84}),
 FileDescription:marked('file','list',{x:42,y:58,size:84}),
 Flask:glyph('flask'),Flask2:glyph('flask'),Focus2:glyph('focus'),Folder:glyph('folder'),
 GitBranch:glyph('split'),HelpCircle:glyph('help'),Hierarchy:glyph('workflow'),
 History:glyph('history'),InfoCircle:glyph('info'),LayoutGrid:glyph('grid-v2'),LayoutSidebarLeft:glyph('sidebar'),
 LayoutSidebarLeftCollapse:marked('sidebar','chevron',{x:66,y:44,size:72,rotate:180}),
 LayoutSidebarLeftExpand:marked('sidebar','chevron',{x:66,y:44,size:72}),
 Maximize:glyph('expand'),MessagePlus:glyph('message-plus'),Minus:glyph('minus'),Pencil:glyph('pencil'),
 Pipeline:glyph('workflow'),PlayerPlay:glyph('play'),Plus:glyph('plus'),
 Progress:glyph('hourglass'),Puzzle:glyph('matrix'),Search:glyph('search'),
 Server:glyph('server'),Settings:glyph('settings'),ShieldLock:glyph('shield'),
 Sparkles:glyph('sparkles'),Square:glyph('square'),SquareCheck:marked('square','check'),
 Upload:glyph('upload'),X:glyph('close'),Zoom:glyph('search'),
 ZoomIn:marked('search','plus',{x:30,y:30,size:64}),
 ZoomOut:marked('search','minus',{x:30,y:30,size:64}),Star:glyph('star'),
 ListDetails:glyph('list'),Note:marked('file','list',{x:42,y:58,size:84}),
 Plug:glyph('plug'),ArrowsSplit2:glyph('split'),Repeat:glyph('refresh'),
 UserCheck:glyph('user-check'),Transform:glyph('transform'),Variable:glyph('variable'),
 HandStop:glyph('hand'),Pointer:glyph('pointer'),ArrowBackUp:glyph('undo'),
 ArrowForwardUp:glyph('undo',{flipX:true}),Trash:glyph('trash'),Code:glyph('code'),
 FocusCentered:glyph('focus'),Sun:glyph('sun'),Moon:glyph('moon'),
};

export const PLATFORM_ICON_NAMES=Object.keys(PLATFORM_ICONS);
export const PLATFORM_ICON_ASSETS=[...new Set(Object.values(PLATFORM_ICONS).flat().map(layer=>layer.glyph))];

export function iconLayers(name){return PLATFORM_ICONS[name]||PLATFORM_ICONS.Circle;}
export function iconAssetPath(glyphName){return `assets/icons/v1/${glyphName}.png`;}
