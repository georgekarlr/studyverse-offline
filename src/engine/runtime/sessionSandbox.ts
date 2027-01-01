import { RunnableLaunch } from './runnableLaunch';
import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import type {InlineSessionAssets} from './sessionAssetPreparation';
import {prepareSessionSandboxDocument,type SessionSourceOptions} from './sessionSandboxDocument';
import {mountPreparedSessionSandbox,type PreparedSessionSandboxOptions,type MountedSessionSandbox} from './preparedSessionSandbox';
import {parseSessionRunnableApp} from './sessionRunnableImport';
import {instantiateSessionGuest} from './sessionRunnableContract';
export type {MountedSessionSandbox} from './preparedSessionSandbox';
export interface SessionSandboxOptions extends Omit<PreparedSessionSandboxOptions,'srcdoc'|'token'|'assets'> {
  source:SessionSourceOptions;
  inlineAssets?:InlineSessionAssets;
}
export function mountSessionSandbox(host:HTMLElement,options:SessionSandboxOptions):MountedSessionSandbox{
  const {source,inlineAssets,...rest}=options;
  const assets=inlineAssets?.assets;
  if(assets?.length&&source.framework!=='vanilla')throw Error('Binary assets require a Vanilla JS session game.');
  const token=crypto.randomUUID();
  const external=source.assetManifest??rest.assetSource?.list();
  const assetManifest=inlineAssets?.assets.length
    ? external?.length ? [...external,...inlineAssets.assetManifest] : inlineAssets.assetManifest
    : external;
  const v2RangeSupported=Boolean(rest.assetSource?.supportsRanges);
  const runtimePolicy=v2RangeSupported?{...source.runtimePolicy,v2RangeSupported:true}:source.runtimePolicy;
  const effectiveSource={...source,...(assetManifest?{assetManifest}:{}),...(runtimePolicy?{runtimePolicy}:{})};
  const guest=prepareSessionSandboxDocument(effectiveSource,token,Boolean(rest.onConsole),assets);
  return mountPreparedSessionSandbox(host,{...rest,assets:guest.assets,token,srcdoc:guest.html});
}

/** Imported outer HTML is never executed. Reuse the host controller and
 * exact frame/source/token gates with only the bounded untrusted guest. */
export function mountImportedSessionSandbox(host:HTMLElement,raw:string,options:Omit<PreparedSessionSandboxOptions,'srcdoc'|'token'>, launch = new RunnableLaunch()):MountedSessionSandbox{
  const parsed = launch.read(raw, parseSessionRunnableApp);
  const declared=parsed.manifest.supported_types;
  if(options.session.supportedTypes.length!==declared.length||declared.some(t=>!options.session.supportedTypes.includes(t)))throw Error('Imported session game supported types do not match the saved manifest.');
  const token=crypto.randomUUID();
  return mountPreparedSessionSandbox(host,{...options,assets:parsed.assets,token,srcdoc:instantiateSessionGuest(parsed.guestDocument,token)});
}

/** Validated binary package, mounted with the existing controller and scoped broker. */
export function mountPackagedSessionSandbox(host:HTMLElement,p:OpenedRunnablePackage,options:Omit<PreparedSessionSandboxOptions,'srcdoc'|'token'>):MountedSessionSandbox{
 const m=p.metadata;
 if(m.category!=='study_session'||m.framework!=='vanilla')throw new Error('Wrong runnable package category.');
 const types=options.session.supportedTypes;
 if(types.length!==m.supportedTypes.length||m.supportedTypes.some(t=>!types.includes(t)))throw new Error('Session package study types do not match.');
 const token=crypto.randomUUID();
 return mountPreparedSessionSandbox(host,{...options,assets:undefined,assetSource:p.assetSource,token,srcdoc:instantiateSessionGuest(p.guestDocument,token)});
}
