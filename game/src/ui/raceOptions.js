export const cameras = {'3d-vista':'Vista','3d-chase':'Chase','3d-cockpit':'Cockpit','2d-topdown':'Tactical'};
export const compounds = {soft:'Soft',hard:'Hard',wet:'Wet'};
export const weatherNames = {sunny:'Sun',rain:'Rain',night:'Night',dynamic:'Dynamic'};
export function cycle(options,current) {
  const keys=Object.keys(options);
  return keys[(keys.indexOf(current)+1)%keys.length];
}
