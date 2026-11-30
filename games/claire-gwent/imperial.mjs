// Illustration order follows the production composition plan. Copies share art.
const entries=[
 ['Imperial Legionary','melee',5,'bond',2],['Black Guard','melee',7],['Imperial Champion','melee',9,'hero'],
 ['Informant','melee',4,'spy'],['Ambassador','melee',6,'spy'],['Imperial Attaché','melee',8,'spy'],
 ['Interrogator','melee',4,'suppression'],['Conscript','melee',4],['Imperial Crossbowman','ranged',5,'bond',2],
 ['Marksman','ranged',6],['Intelligence Officer','ranged',4,'suppression'],['Imperial Physician','ranged',3,'medic'],
 ['Standard Bearer','ranged',4,'morale'],['Court Sorceress','ranged',8,'hero'],['Auxiliary Archer','ranged',4],
 ['Imperial Ballista','siege',6],['Heavy Scorpion','siege',7],['Imperial Engineer','siege',4,'medic'],
 ['Sapper','siege',5],['Artillery Officer','siege',5]
];
export const imperialUnits=entries.flatMap(([name,row,power,ability='',copies=1],i)=>
 Array.from({length:copies},()=>({name,row,power,ability,kind:'unit',art:'imperial-'+Math.floor(i/3)+'-'+i%3+'.webp'})));

export const imperialSpecialArt={
  'Command Horn':'imperial-7-2.webp', Decoy:'imperial-8-0.webp', Scorch:'imperial-8-1.webp',
  Frost:'imperial-8-2.webp', Fog:'imperial-9-0.webp', Rain:'imperial-9-1.webp', 'Clear Skies':'imperial-9-2.webp'
};
