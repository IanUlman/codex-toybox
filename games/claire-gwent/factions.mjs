// Public definitions. Gameplay state stores only IDs and exhaustion.
export const factions = {
  nilfgaard:{name:'Nilfgaard',passive:'Imperial Supremacy',description:'Win tied rounds unless the opponent also has Imperial Supremacy.',winsTies:true,leaders:['chancellor','spymaster','general']},
  northern: {
    name: 'Northern Realms', passive: 'Momentum',
    description: 'After winning a non-final round, draw one card if your deck has any left.',
    winDraw: 1, leaders: ['marshal', 'siegemaster', 'magister']
  }
};
export const leaders = {
  chancellor:{name:'The Imperial Chancellor',ability:'Requisition',description:'Take an opposing discarded non-hero unit into your hand.',art:'imperial-6-2.webp'},
  spymaster:{name:'The Spymaster',ability:'Privileged Information',description:'Privately see up to three randomly chosen opposing hand cards at this moment. Draw one if available.',art:'imperial-7-0.webp'},
  general:{name:'The Black General',ability:'Calculated Destruction',description:'In an enemy row worth at least ten, destroy all highest-strength non-hero units tied there.',art:'imperial-7-1.webp'},
  marshal: {name:'The Lord Marshal', ability:'Rally the Troops', description:'Clear all weather on both sides.', art:'leader-0.webp'},
  siegemaster: {name:'The Siegemaster', ability:'Overwhelming Firepower', description:'Double friendly non-hero siege strength for this round, including later arrivals. Shares the Command Horn multiplier.', art:'leader-1.webp'},
  magister: {name:'The Court Magister', ability:'Command the Elements', description:'Choose Frost, Fog or Rain from your remaining deck and play it immediately.', art:'leader-2.webp'}
};
export function selectLeader(choice, faction, rng){
  const options=factions[faction].leaders;
  if(choice==='random')return options[Math.floor(rng()*options.length)];
  if(!options.includes(choice))throw Error('Unknown leader');
  return choice;
}
