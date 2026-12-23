import { mkdir, copyFile, cp, rm } from "node:fs/promises";
await rm("www",{recursive:true,force:true});await mkdir("www",{recursive:true});
for(const f of ["index.html","styles.css","app.js","manifest.webmanifest","onesignal-client.js","onesignal-native.js"]){try{await copyFile(f,"www/"+f)}catch(e){if(e.code!=="ENOENT")throw e}}
try{await cp("push","www/push",{recursive:true})}catch(e){if(e.code!=="ENOENT")throw e}
console.log("Bilal Connect web build created in ./www");