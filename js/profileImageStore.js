const DATABASE_NAME = "teacher-exam-lab";
const DATABASE_VERSION = 1;
const STORE_NAME = "profileImages";
let databasePromise;

function openDatabase(){
  if(typeof indexedDB === "undefined"){
    return Promise.reject(new Error("เบราว์เซอร์นี้ไม่รองรับ IndexedDB"));
  }
  if(!databasePromise){
    databasePromise = new Promise((resolve,reject)=>{
      const request = indexedDB.open(DATABASE_NAME,DATABASE_VERSION);
      request.onupgradeneeded = ()=>{
        const database = request.result;
        if(!database.objectStoreNames.contains(STORE_NAME)){
          database.createObjectStore(STORE_NAME,{keyPath:"profileId"});
        }
      };
      request.onsuccess = ()=>{
        const database = request.result;
        database.onversionchange = ()=>database.close();
        resolve(database);
      };
      request.onerror = ()=>{
        databasePromise = null;
        reject(request.error || new Error("เปิดฐานข้อมูลรูปโปรไฟล์ไม่สำเร็จ"));
      };
      request.onblocked = ()=>{
        databasePromise = null;
        reject(new Error("ฐานข้อมูลรูปโปรไฟล์กำลังถูกใช้งานในแท็บอื่น"));
      };
    });
  }
  return databasePromise;
}

function runTransaction(mode,operation){
  return openDatabase().then(database=>new Promise((resolve,reject)=>{
    let transaction;
    try{
      transaction = database.transaction(STORE_NAME,mode);
    }catch(error){
      reject(error);
      return;
    }

    let result;
    transaction.oncomplete = ()=>resolve(result);
    transaction.onerror = ()=>reject(transaction.error || new Error("ทำรายการรูปโปรไฟล์ไม่สำเร็จ"));
    transaction.onabort = ()=>reject(transaction.error || new Error("รายการรูปโปรไฟล์ถูกยกเลิก"));
    try{
      const request = operation(transaction.objectStore(STORE_NAME),value=>{result=value;});
      if(request) request.onerror = ()=>reject(request.error || new Error("อ่านหรือบันทึกรูปโปรไฟล์ไม่สำเร็จ"));
    }catch(error){
      transaction.abort();
      reject(error);
    }
  }));
}

function requireProfileId(profileId){
  if(typeof profileId !== "string" || !profileId.trim()){
    throw new Error("ต้องระบุ profileId เพื่อจัดการรูปโปรไฟล์");
  }
}

export const profileImageStore = {
  get(profileId){
    requireProfileId(profileId);
    return runTransaction("readonly",(store,setResult)=>{
      const request = store.get(profileId);
      request.onsuccess = ()=>setResult(request.result || null);
      return request;
    });
  },
  save(profileId,blob){
    requireProfileId(profileId);
    if(typeof Blob === "undefined" || !(blob instanceof Blob) || !blob.type.startsWith("image/")){
      return Promise.reject(new Error("ข้อมูลรูปโปรไฟล์ไม่ถูกต้อง"));
    }
    const record = {
      profileId,
      blob,
      mimeType: blob.type,
      updatedAt: new Date().toISOString()
    };
    return runTransaction("readwrite",store=>store.put(record));
  },
  delete(profileId){
    requireProfileId(profileId);
    return runTransaction("readwrite",store=>store.delete(profileId));
  }
};
