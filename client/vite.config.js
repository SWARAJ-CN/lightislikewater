import {defineConfig} from 'vite'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {localizeFirstPaint} from './first-paint.js'
const require=createRequire(import.meta.url)
function optional(name,fallback){try{return require.resolve(name)}catch{return fileURLToPath(new URL(fallback,import.meta.url))}}
export default defineConfig({
 plugins:[{name:'first-paint-language',transformIndexHtml:localizeFirstPaint}],
 optimizeDeps:{include:['three/addons/loaders/HDRLoader.js','cannon-es','@react-three/drei/core/Gltf.js','@react-three/fiber','three/webgpu','three/tsl']},
 resolve:{alias:{'game-router':optional('react-router-dom','./src/app/localRouter.jsx'),'game-audio':optional('howler','./src/game/audio/nativeClip.js')}},
 server:{port:5173,proxy:{'/api':{
   target:'http://127.0.0.1:4000',
   configure(proxy) {
     proxy.on('proxyReq',(outgoing,request)=>{
       outgoing.setHeader('x-forwarded-for',request.socket.remoteAddress || '127.0.0.1');
     });
   }
 }}},
 build:{target:'es2022',rolldownOptions:{onwarn(warning,normal){if(warning.code!=='MODULE_LEVEL_DIRECTIVE')normal(warning)}}},
 esbuild:{jsx:'automatic'}
})
