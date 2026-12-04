import {buildSessionSandboxDocument,type SessionSourceOptions} from './sessionSandboxDocument';
import {mountPreparedSessionSandbox,type PreparedSessionSandboxOptions,type MountedSessionSandbox} from './preparedSessionSandbox';
export type {MountedSessionSandbox} from './preparedSessionSandbox';
export interface SessionSandboxOptions extends Omit<PreparedSessionSandboxOptions,'srcdoc'|'token'>{source:SessionSourceOptions}
export function mountSessionSandbox(host:HTMLElement,options:SessionSandboxOptions):MountedSessionSandbox{
  const {source,...rest}=options;
  const token=crypto.randomUUID();
  return mountPreparedSessionSandbox(host,{...rest,token,srcdoc:buildSessionSandboxDocument(source,token)});
}
