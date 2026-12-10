export function initialTheme(){
 try{const saved=localStorage.getItem('hu-theme');return saved==='light'||saved==='dark'?saved:'light';}catch{return 'light';}
}
