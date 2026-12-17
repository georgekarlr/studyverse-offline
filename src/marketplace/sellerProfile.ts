export const platforms = {
  youtube: ['YouTube', 'https://www.youtube.com/@'],
  facebook: ['Facebook', 'https://www.facebook.com/'],
  instagram: ['Instagram', 'https://www.instagram.com/'],
  tiktok: ['TikTok', 'https://www.tiktok.com/@'],
  x: ['X', 'https://x.com/'],
  github: ['GitHub', 'https://github.com/'],
} as const;
export type Platform = keyof typeof platforms;
export const platformKeys = Object.keys(platforms) as Platform[];
export const handlePattern = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,49}$/;
export const sellerNamePattern = /^[A-Za-z0-9][A-Za-z0-9 ._-]{1,34}[A-Za-z0-9]$/;
export type PublicSeller = {id:string; name:string; bio:string; socials:Partial<Record<Platform,string>>};

export function isPublicSeller(value:unknown): value is PublicSeller {
  if (!value || typeof value !== 'object') return false;
  const {id,name,bio,socials} = value as PublicSeller;
  return typeof id==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
    && typeof name==='string' && sellerNamePattern.test(name)
    && typeof bio==='string' && bio.length<=240
    && !!socials && typeof socials==='object' && !Array.isArray(socials)
    && Object.entries(socials).every(([k,v]) => Object.hasOwn(platforms,k) && typeof v==='string' && handlePattern.test(v));
}

export type SellerProfile = PublicSeller & {visible:boolean; version:number};
export type SellerInput = Omit<SellerProfile,'id'>;

export function readProfile(value:unknown): SellerProfile {
  const profile=value as SellerProfile;
  if (!isPublicSeller(profile) || typeof profile.visible!=='boolean' ||
      !Number.isSafeInteger(profile.version) || profile.version<1) {
    throw new Error('Reload your seller details to try again.');
  }
  return profile;
}

export function cleanSellerInput(input:SellerInput): SellerInput {
  const name=input.name.normalize('NFKC').trim().replace(/\s+/gu,' ');
  if (!sellerNamePattern.test(name)) throw new Error('Check your seller name. Start and end with a letter or number.');
  const socials:SellerInput['socials']={};
  for(const key of platformKeys) {
    const raw=input.socials[key]?.trim();
    if(!raw) continue;
    const handle=raw.replace(/^@/,'');
    if(!handlePattern.test(handle)) throw new Error('Check your '+platforms[key][0]+' username. Enter just the handle, without a link.');
    socials[key]=handle;
  }
  return {name,bio:input.bio.trim(),socials,visible:input.visible,version:input.version};
}
