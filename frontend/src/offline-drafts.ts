export type OfflineImage = { name: string; type: string; lastModified: number; blob: Blob };
export type ReportDraft = {
  id: string;
  ownerId: string;
  key: string;
  title: string;
  description: string;
  category: string;
  categoryConfirmed: boolean;
  landmark: string;
  additionalDetails: string;
  latitude: number|null;
  longitude: number|null;
  images: OfflineImage[];
  updatedAt: string;
  syncWhenOnline?: boolean;
  syncError?: string;
};

const databaseName='civicsignal-private-drafts';
let databasePromise:Promise<IDBDatabase>|null=null;

function database():Promise<IDBDatabase>{
  if(!('indexedDB' in window))return Promise.reject(new Error('This browser does not support local drafts.'));
  if(!databasePromise)databasePromise=new Promise((resolve,reject)=>{
    const request=indexedDB.open(databaseName,1);
    request.onupgradeneeded=()=>{const db=request.result;const store=db.createObjectStore('reports',{keyPath:'id'});store.createIndex('ownerId','ownerId',{unique:false});};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error??new Error('Local draft storage could not be opened.'));
  });
  return databasePromise;
}

export async function listReportDrafts(ownerId:string):Promise<ReportDraft[]>{
  const db=await database();
  return new Promise((resolve,reject)=>{
    const request=db.transaction('reports','readonly').objectStore('reports').index('ownerId').getAll(ownerId);
    request.onsuccess=()=>resolve((request.result as ReportDraft[]).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));
    request.onerror=()=>reject(request.error??new Error('Local drafts could not be loaded.'));
  });
}

export async function saveReportDraft(draft:ReportDraft):Promise<void>{
  const db=await database();
  await new Promise<void>((resolve,reject)=>{
    const request=db.transaction('reports','readwrite').objectStore('reports').put(draft);
    request.onsuccess=()=>resolve();request.onerror=()=>reject(request.error??new Error('Draft could not be saved on this device.'));
  });
}

export async function deleteReportDraft(ownerId:string,id:string):Promise<void>{
  const db=await database();
  await new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction('reports','readwrite');const store=transaction.objectStore('reports');const request=store.get(id);
    request.onsuccess=()=>{if((request.result as ReportDraft|undefined)?.ownerId===ownerId)store.delete(id);};
    transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error??new Error('Draft could not be deleted.'));
  });
}

export async function clearReportDrafts(ownerId:string):Promise<void>{
  const drafts=await listReportDrafts(ownerId);
  const db=await database();
  await new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction('reports','readwrite');const store=transaction.objectStore('reports');
    for(const draft of drafts)store.delete(draft.id);
    transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error??new Error('Account drafts could not be cleared.'));
  });
}
