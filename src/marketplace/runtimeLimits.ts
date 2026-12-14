import {marketplaceBinaryPackageEnabled} from './releasePolicy';
export const MARKETPLACE_MAX_HTML_BYTES=14*1024*1024;
export const RUNNABLE_PACKAGE_MAX_BYTES=269*1024*1024;
export function marketplaceRuntimeByteLimit():number{return marketplaceBinaryPackageEnabled()?RUNNABLE_PACKAGE_MAX_BYTES:MARKETPLACE_MAX_HTML_BYTES;}
