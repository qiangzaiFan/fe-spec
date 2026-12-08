export interface ScanOptions {
    fix:Boolean;
    quiet:Boolean;
}

export default function scan(options:ScanOptions){
    console.log("执行模式：" ,options.fix?'修复':'扫描');
    console.log("仅报告错误：",options.quiet);
    
}