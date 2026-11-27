const path=require('node:path')
module.exports={content:[path.join(__dirname,'index.html'),path.join(__dirname,'src/**/*.{js,jsx}')],theme:{extend:{colors:{brass:'#d7b77a',ink:'#0b100f'}}}}
