'use client';

import {createContext, useCallback, useContext, useEffect, useState, type ReactNode, type Dispatch, type SetStateAction} from 'react';
import {api, setApiLocale} from '@/lib/api';
import {DEFAULT_LOCALE, isLocale, LOCALE_STORAGE_KEY, type Locale} from '@/lib/i18n';
import type {InvoiceDraft} from '@/lib/invoice-api';

type ActivityInput = {title:string; detail:string; type:'created'|'converted'|'validated'|'rendered'};
type Activity = ActivityInput & {id:string; time:Date};
type Workspace = {
  draft:InvoiceDraft; setDraft:Dispatch<SetStateAction<InvoiceDraft>>;
  activity:Activity[]; addActivity:(input:ActivityInput)=>void;
  connection:'checking'|'online'|'offline'; recheckConnection:()=>void;
  locale:Locale; setLocale:(next:Locale)=>void;
};
const Context = createContext<Workspace | null>(null);

export function WorkspaceProvider({children}:{children:ReactNode}) {
  const [draft,setDraft] = useState<InvoiceDraft>({document_type:'380',seller:{},buyer:{},lines:[{}]});
  const [activity,setActivity] = useState<Activity[]>([]);
  const [connection,setConnection] = useState<Workspace['connection']>('checking');
  const [check,setCheck] = useState(0);
  const [locale,setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (isLocale(saved)) {
        setLocaleState(saved);
        setApiLocale(saved);
        document.documentElement.lang = saved;
      }
    } catch { /* ignore storage restrictions */ }
  },[]);

  const setLocale = useCallback((next:Locale) => {
    setLocaleState(next);
    setApiLocale(next);
    document.documentElement.lang = next;
    try { window.localStorage.setItem(LOCALE_STORAGE_KEY, next); } catch { /* ignore */ }
  },[]);

  const addActivity = useCallback((input:ActivityInput) => setActivity(current => [{...input,id:crypto.randomUUID(),time:new Date()},...current].slice(0,20)),[]);
  useEffect(() => {
    const controller = new AbortController();
    api.health(controller.signal).then(() => setConnection('online')).catch(error => {
      if (error.name !== 'AbortError') setConnection('offline');
    });
    return () => controller.abort();
  },[check]);
  const recheckConnection = useCallback(() => {setConnection('checking');setCheck(value=>value+1);},[]);
  return <Context.Provider value={{draft,setDraft,activity,addActivity,connection,recheckConnection,locale,setLocale}}>{children}</Context.Provider>;
}
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error('WorkspaceProvider is missing');
  return value;
}
export function useLocale(): Locale {
  return useWorkspace().locale;
}
