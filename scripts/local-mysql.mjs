import { spawn,spawnSync } from 'node:child_process';
import { mkdir,access } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
export async function startLocalMysql() {
  const port=Number(process.env.PREVIEW_DB_PORT||3341);
  if(port===3306 || port<1024 || port>65535)throw new Error('Preview must use an isolated non-production MySQL port.');
  const directory=path.resolve('.local/mysql');await mkdir(directory,{recursive:true});
  const executable=process.env.MYSQLD_PATH||'mysqld';
  try {
    const existing=await mysql.createConnection({host:'127.0.0.1',port,user:'root',password:''});
    const [[row]]=await existing.query('SELECT @@datadir directory');await existing.end();
    if(path.resolve(row.directory).toLowerCase()!==directory.toLowerCase())throw new Error('The preview port is already used by a different MySQL data directory.');
    return {port,stop:async()=>{}};
  }catch(error){if(!['ECONNREFUSED','ECONNRESET'].includes(error.code))throw error;}
  try{await access(path.join(directory,'mysql'));}catch{
    const initialized=spawnSync(executable,['--no-defaults','--initialize-insecure',`--datadir=${directory}`],{encoding:'utf8',windowsHide:true});
    if(initialized.status!==0)throw new Error('Could not initialize isolated MySQL. Set MYSQLD_PATH to mysqld.exe. '+(initialized.stderr||initialized.error?.message));
  }
  const child=spawn(executable,['--no-defaults',`--datadir=${directory}`,`--port=${port}`,'--bind-address=127.0.0.1','--mysqlx=OFF','--console'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
  let logs='';child.stderr.on('data',data=>{logs=(logs+data).slice(-4000);});
  for(let i=0;i<60;i++){
    if(child.exitCode!==null)throw new Error('Isolated MySQL exited: '+logs);
    try{const connection=await mysql.createConnection({host:'127.0.0.1',port,user:'root',password:''});await connection.end();return {port,stop:async()=>{child.kill();}};}catch{}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  child.kill();throw new Error('Isolated MySQL did not become ready: '+logs);
}
