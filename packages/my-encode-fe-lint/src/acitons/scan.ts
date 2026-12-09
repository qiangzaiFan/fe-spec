import {ESLint} from 'eslint'
export interface ScanOptions {
    fix:Boolean;
    quiet:Boolean;
}

export default async function scan(options:ScanOptions):Promise<number>{
    // console.log("执行模式：" ,options.fix?'修复':'扫描');
    // console.log("仅报告错误：",options.quiet);
    const eslint = new ESLint({
        useEslintrc:false,
        overrideConfig:{
            env:{
                es2021:true,
                node:true
            },
            parserOptions:{
                ecmaVersion:2021
            },
            rules:{
                'no-unused-vars':'error',
                'no-console':'warn'
            }
        }
    })

    const results = await eslint.lintFiles('src/example.js')
    let errorCount = 0 
    let warningCount = 0
    let shownMessageCount = 0

    for(const result of results){
        errorCount += result.errorCount
        if(!options.quiet){
            warningCount += result.warningCount
        }

        for(const message of result.messages){
            if(options.quiet && message.severity !== 2){
                continue
            }

            const level = message.severity ===2 ? '错误':'警告';
            const rule = message.ruleId || "解析错误"
            console.log(`${message.line ?? 0}:${message.column ?? 0} ${level} ${rule}: ${message.message}`);
           shownMessageCount +=1 
        }
    }

    if(shownMessageCount === 0){
        console.log(options.quiet ? '未发现错误': '未发现规范问题');
    }else {
    console.log(`错误：${errorCount}，警告：${warningCount}`);
  }
  return errorCount
}