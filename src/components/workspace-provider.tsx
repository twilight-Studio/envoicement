'use client';

import {createContext, useCallback, useContext, useEffect, useState, type ReactNode, type Dispatch, type SetStateAction} from 'react';
import {api} from '@/lib/api';
import type {InvoiceDraft} from '@/lib/invoice-api';

type ActivityInput = {title:string; detail:string; type:'created'|'converted'|'validated'|'rendered'};
type Activity = ActivityInput & {id:string; time:Date};
type Workspace = {
  draft:InvoiceDraft; setDraft:Dispatch<SetStateAction<InvoiceDraft>>;
  activity:Activity[]; addActivity:(input:ActivityInput)=>void;
  connection:'checking'|'online'|'offline'; recheckConnection:()=>void;
};
const Context = createContext<Workspace | null>(null);

export function WorkspaceProvider({children}:{children:ReactNode}) {
  const [draft,setDraft] = useState<InvoiceDraft>({document_type:'380',seller:{},buyer:{},lines:[{}]});
  const [activity,setActivity] = useState<Activity[]>([]);
  const [connection,setConnection] = useState<Workspace['connection']>('checking');
  const [check,setCheck] = useState(0);
  const addActivity = useCallback((input:ActivityInput) => setActivity(current => [{...input,id:crypto.randomUUID(),time:new Date()},...current].slice(0,20)),[]);
  useEffect(() => {
    const controller = new AbortController();
    api.health(controller.signal).then(() => setConnection('online')).catch(error => {
      if (error.name !== 'AbortError') setConnection('offline');
    });
    return () => controller.abort();
  },[check]);
  const recheckConnection = useCallback(() => {setConnection('checking');setCheck(value=>value+1);},[]);
  return <Context.Provider value={{draft,setDraft,activity,addActivity,connection,recheckConnection}}>{children}</Context.Provider>;
}
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error('WorkspaceProvider is missing');
  return value;
}
