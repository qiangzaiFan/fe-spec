#!/user/bin/env node

import {program} from 'commander'
import scan from './acitons/scan'
program.name("my-encode-fe-lint").description("前端代码规范").version("1.0.0")

program.command("scan").description("扫描代码规范问题")
.option("-q,--quiet","仅报告错误信息")
.action(async(cmd:any)=>{
   const erroCount = await scan({
        fix:false,
        quiet:Boolean(cmd.quiet)
    })
    if(erroCount>0){
        process.exitCode = 1
    }
    // console.log("执行扫描命令");
    // console.log("仅报告错误：",Boolean(cmd.quiet));
    
})

program.command("fix").description("修复代码规范问题").action(()=>{
    // console.log("执行修复命令");
    console.log('自动修复将在后续阶段实现');
    // scan({
    //     fix:true,
    //     quiet:false
    // })
})

program.parseAsync(process.argv).catch((error:unknown)=>{
    console.error(error);
    process.exitCode = 1 
})

