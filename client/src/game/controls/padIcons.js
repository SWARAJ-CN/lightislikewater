// Embed the small PNGs in the game bundle so installed and single-file editions can draw the pad offline.
import sprint from './icons/sprint.png?inline';
import jump from './icons/jump.png?inline';
import interact from './icons/interact.png?inline';
import swap from './icons/swap.png?inline';
import boat from './icons/boat.png?inline';
import dim from './icons/dim.png?inline';
import brighten from './icons/brighten.png?inline';
import move from './icons/move.png?inline';
import up from './icons/up.png?inline';

export const padIcons = {
  sprint: {image:sprint, label:'Sprint', author:'Magnific', source:'https://www.flaticon.com/free-icon/sprinting_72956'},
  jump: {image:jump, label:'Jump', author:'Magnific', source:'https://www.flaticon.com/free-icon/jumping_114446'},
  interact: {image:interact, label:'Interact', author:'Rooman12', source:'https://www.flaticon.com/free-icon/hand_11004582'},
  swap: {image:swap, label:'Swap', author:'NX Icon', source:'https://www.flaticon.com/free-icon/switch-user_17437957'},
  boat: {image:boat, label:'Board', author:'Andy Horvath', source:'https://www.flaticon.com/free-icon/canoe_11729812'},
  dim: {image:dim, label:'Dim', author:'vectaicon', source:'https://www.flaticon.com/free-icon/brightness-low_10278858'},
  brighten: {image:brighten, label:'Brighten', author:'vectaicon', source:'https://www.flaticon.com/free-icon/brightness_10278867'},
  move: {image:move, label:'Move', author:'Magnific', source:'https://www.flaticon.com/free-icon/move-an-object-four-arrows-interface-symbol_50685'},
  up: {image:up, label:'Directional arrows', author:'Magnific', source:'https://www.flaticon.com/free-icon/up-arrow-filled-angle_59510'},
};
