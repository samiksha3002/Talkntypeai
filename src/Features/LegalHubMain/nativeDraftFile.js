import {decodeNativeDraft} from '../../../utils/nativeDraft.js';
import {fillNativeDocx} from '../../../utils/fillNativeDocx.js';
import catalog from '../../../data/motor-claim/catalog.json';
const sources=import.meta.glob('../../../data/motor-claim/*.docx',{eager:true,query:'?url',import:'default'});
/** @param {string} content */
export async function nativeDraftFile(content) {
 const data=decodeNativeDraft(content);
 if(!data)return null;
 const template=catalog.find(t=>t._id===data.templateId);
 if(!template)throw new Error('Source template not found.');
 const url=sources['../../../data/motor-claim/'+template.nativeFile];
 if(typeof url!=='string')throw new Error('Source document asset is missing.');
 const response=await fetch(url);
 if(!response.ok)throw new Error('Could not load the source document.');
 const bytes=await fillNativeDocx(await response.arrayBuffer(),data.values);
 return new Blob([new Uint8Array(bytes).buffer],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
