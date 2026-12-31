// Compatibility layer for the query and batch operations used by the existing
// learning services. All reads and commits go to Postgres, never to Firestore.
type Data = Record<string, any>;
type Read = { collection: string; id?: string; equals?: Data };
type Write = Read & { type: string; body?: Data };
type Slice = { revision: number; rows: {id:string; body:Data}[] };
export async function bridge(action: string, init: RequestInit) {
  const key=process.env.STORE_KEY;
  const base=process.env.SUPABASE_URL;
  if(!key || !base) throw Error('Penyimpanan belum dikonfigurasi.');
  const headers = new Headers(init.headers);
  headers.set('x-worker-key',key);
  return fetch(base+'/functions/v1/siberaga-store/'+action,{...init,headers,method:'POST',redirect:'manual'});
}
async function rpc<T>(action:string, input:object):Promise<T> {
  const response=await bridge(action,{headers:{'content-type':'application/json'},body:JSON.stringify(input)});
  if(!response.ok){
    const {code}=await response.json().catch(()=>({})) as Data;
    throw Object.assign(Error('Operasi penyimpanan gagal.'),{code:code==='23505'?6:code});
  }
  return response.json() as Promise<T>;
}
class Instant extends Date {
  static nowValue(){return new Instant()}
  static fromMillis(ms:number){return new Instant(ms)}
  toDate(){return new Date(this.getTime())}
  toMillis(){return this.getTime()}
}
export const FieldValue={serverTimestamp:()=>new Instant()};
export const FieldPath={documentId:()=> '__name__'};
export const Timestamp={now:Instant.nowValue,fromMillis:Instant.fromMillis};
class Snapshot {
  constructor(public ref:Doc, private body?:Data){}
  get id(){return this.ref.id}
  get exists(){return !!this.body}
  data(){return this.body}
}
class Doc {
  constructor(public collection:string,public id:string){
    if(!id || id.includes('/')) throw Error('Invalid document ID');
  }
  spec(){return {collection:this.collection,id:this.id}}
  parse(s:Slice){return new Snapshot(this,s.rows[0]?.body)}
  async get(){return this.parse((await read([this.spec()]))[0])}
  set(body:Data,opts?:{merge?:boolean}){return new Batch().set(this,body,opts).commit()}
  update(body:Data){return new Batch().update(this,body).commit()}
  delete(){return new Batch().delete(this).commit()}
  create(body:Data){return new Batch().create(this,body).commit()}
}
const read=(queries:Read[])=>rpc<Slice[]>('read',{queries});
type Filter=[string,string,any];
class Query {
  filters:Filter[]=[];
  sorting:[string,string][]=[];
  max?:number;
  cursor?:Snapshot;
  constructor(public collection:string){}
  private copy(extra:Data){return Object.assign(new Query(this.collection),this,extra)}
  doc(id:string=crypto.randomUUID()){return new Doc(this.collection,id)}
  where(field:string,op:string,value:any):Query {
    if(!['==','in','>=','<='].includes(op)||value===undefined)throw Error('Invalid query');
    return this.copy({filters:[...this.filters,[field,op,value]]});
  }
  orderBy(field:string,dir='asc'):Query{return this.copy({sorting:[...this.sorting,[field,dir]]})}
  startAfter(doc:Snapshot):Query{return this.copy({cursor:doc})}
  limit(n:number):Query{return this.copy({max:n})}
  spec(){return {collection:this.collection,equals:Object.fromEntries(this.filters.filter(f=>f[1]==='==').map(([k,,v])=>[k,v]))}}
  parse(s:Slice){
    const value=(d:Snapshot,k:string)=>k==='__name__'?d.id:d.data()?.[k];
    const compare=(a:Snapshot,b:Snapshot)=>{
      for(const [k,dir] of this.sorting){
        const x=value(a,k),y=value(b,k);
        if(x!==y)return (x<y?-1:1)*(dir==='desc'?-1:1);
      }
      return a.id===b.id?0:a.id<b.id?-1:1;
    };
    const docs=s.rows.map(r=>new Snapshot(this.doc(r.id),r.body)).filter(d=>this.filters.every(([k,op,v])=>{
      const x=value(d,k);
      return op==='=='?x===v:op==='in'?v.includes(x):op==='>='?x>=v:x<=v;
    })&&(!this.cursor||compare(d,this.cursor)>0)).sort(compare).slice(0,this.max);
    return {docs,empty:!docs.length,size:docs.length,forEach:docs.forEach.bind(docs)};
  }
  async get(){return this.parse((await read([this.spec()]))[0])}
  count(){return {get:async()=>{const {size}=await this.get();return {data:()=>({count:size})}}}}
}
class Batch {
  protected writes:Write[]=[];
  protected expected:Record<string,number>={};
  set(doc:Doc,body:Data,opts?:{merge?:boolean}){this.writes.push({...doc.spec(),type:opts?.merge?'merge':'set',body});return this}
  update(doc:Doc,body:Data){this.writes.push({...doc.spec(),type:'update',body});return this}
  create(doc:Doc,body:Data){this.writes.push({...doc.spec(),type:'create',body});return this}
  delete(doc:Doc){this.writes.push({...doc.spec(),type:'delete'});return this}
  async commit(){if(this.writes.length)await rpc('commit',{writes:this.writes,expected:this.expected})}
}
class Transaction extends Batch {
  // Coalesce reads started in the same turn (e.g. all course progress IDs).
  private queue:{spec:Read;resolve:(s:Slice)=>void;reject:(e:any)=>void}[]=[];
  async get<T extends Doc|Query>(q:T):Promise<ReturnType<T['parse']>> {
    const result=await new Promise<Slice>((resolve,reject)=>{
      this.queue.push({spec:q.spec(),resolve,reject});
      if(this.queue.length===1)queueMicrotask(async()=>{
        const jobs=this.queue.splice(0);
        try{const results=await read(jobs.map(j=>j.spec));jobs.forEach((j,i)=>j.resolve(results[i]))}
        catch(err){jobs.forEach(j=>j.reject(err))}
      });
    });
    this.expected[q.collection]??=result.revision;
    if(this.expected[q.collection]!==result.revision)throw Object.assign(Error('Stale read'),{code:'40001'});
    return q.parse(result) as ReturnType<T['parse']>;
  }
}
export const adminDb={
  collection:(name:string)=>new Query(name),
  batch:()=>new Batch(),
  async getAll(...refs:Doc[]){const data=await read(refs.map(r=>r.spec()));return refs.map((r,i)=>r.parse(data[i]))},
  async runTransaction<T>(fn:(tx:Transaction)=>Promise<T>):Promise<T>{
    for(let i=0;;i++){
      try{const tx=new Transaction();const result=await fn(tx);await tx.commit();return result}
      catch(error:any){if(error.code!=='40001'||i>=4)throw error}
    }
  }
};
