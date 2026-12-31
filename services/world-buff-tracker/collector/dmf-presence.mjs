/**
 * Who is standing nearby, kept only as far as it can answer "is the Faire here?". A creature whose
 * name is known and is not Faire staff is never retained; one not named yet is held until it is.
 */
export function createDmfPresence(isFaireNpc){
 const nearby=new Map(),names=new Map();
 const irrelevant=entry=>names.has(entry)&&!isFaireNpc(names.get(entry));
 return {
  see(unit){if(!irrelevant(unit.entry))nearby.set(unit.guid,unit.entry);},
  gone(guid){nearby.delete(guid);},
  named(entry,name){names.set(entry,name);if(irrelevant(entry))for(const [guid,seen] of nearby)if(seen===entry)nearby.delete(guid);},
  /** The name of one Faire NPC in view, or null. */
  faireNpc(){for(const entry of nearby.values()){const name=names.get(entry);if(name&&isFaireNpc(name))return name;}return null;},
  sizes(){return {dmf_tracked:nearby.size,dmf_creature_names:names.size};},
 };
}
