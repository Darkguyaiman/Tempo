import {readdir,readFile} from 'node:fs/promises';
import path from 'node:path';
const extensions=new Set(['.js','.mjs','.ejs','.css','.sql','.md','.json','.html','.svg','.txt','.yml','.yaml']);
export function assertTextEncoding(buffer,filename){
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{throw new Error(`${filename}: invalid UTF-8. Save this file as UTF-8.`);}
 const broken=/\uFFFD|\u00e2\u20ac|\u00ef\u00bf\u00bd|\u00c2[\u00a0\u00b7]/u;
 const match=text.match(broken);if(match){const line=text.slice(0,match.index).split('\n').length;throw new Error(`${filename}:${line}: broken text encoding. Restore the original character.`);}
}
export async function checkTextEncoding(root=process.cwd()){
 const files=[];
 async function walk(directory){for(const entry of await readdir(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory())await walk(file);else if(entry.isFile()&&extensions.has(path.extname(entry.name)))files.push(file);}}
 for(const name of ['src','scripts','database','tests','public'])await walk(path.join(root,name));
 for(const entry of await readdir(root,{withFileTypes:true}))if(entry.isFile()&&(extensions.has(path.extname(entry.name))||['.editorconfig','.gitignore','.env.example'].includes(entry.name)))files.push(path.join(root,entry.name));
 for(const file of files)assertTextEncoding(await readFile(file),path.relative(root,file));
 return files.length;
}
