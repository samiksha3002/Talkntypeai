import fs from 'node:fs';
/** @typedef {{_id:string,title:string,category:string,nativeFile:string,fields:Record<string,string>,templateBody:string,sourceRange:number[]}} MotorTemplate */
/** @type {MotorTemplate[]} */
export const motorTemplates = JSON.parse(fs.readFileSync(new URL('../data/motor-claim/catalog.json', import.meta.url), 'utf8'));
/** @param {string} id */
export const motorTemplate = id => motorTemplates.find(t => t._id === String(id));
