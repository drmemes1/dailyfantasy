import { useMemo } from 'react';
import type { Route } from './route';

// A simplified overview from the route itself. No second map request or third-party image.
export function RouteArt({route}:{route:Route}) {
  const points = useMemo(()=>{
    const cos = Math.cos(route.points[0][1]*Math.PI/180);
    let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
    const path=route.points.map(([lon,lat])=>{
      const x=lon*cos, y=-lat;
      left=Math.min(left,x); right=Math.max(right,x); top=Math.min(top,y); bottom=Math.max(bottom,y);
      return {x,y};
    });
    const scale=Math.min(306/(right-left || 1e-8),110/(bottom-top || 1e-8));
    return path.map(p=>({x:180+(p.x-(left+right)/2)*scale,y:90+(p.y-(top+bottom)/2)*scale}));
  },[route]);
  const end=points[points.length-1];
  return <svg role="img" aria-label="Route overview from start dot to destination flag" viewBox="0 0 360 166" style={{width:'100%',flexShrink:0,borderRadius:20}}>
    <defs><pattern id="mesh" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="11" cy="11" r="1.6" fill="#96d1c9"/></pattern></defs>
    <rect width="360" height="166" fill="#def5ef"/><rect width="360" height="166" fill="url(#mesh)"/>
    <g strokeLinejoin="round" strokeLinecap="round" fill="none">
      {['white',route.live?'#087658':'#5244cc'].map((color,i)=><polyline key={color} stroke={color} strokeWidth={i?5:11}
        points={points.map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join(' ')}/>)}
      {route.live?.sections.map(({start,end,color},i)=><polyline key={'traffic'+i} stroke={color} strokeWidth="5"
        points={points.slice(start,end+1).map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join(' ')}/>)}
      <circle cx={points[0].x} cy={points[0].y} r="8" fill="#12a288" stroke="white" strokeWidth="4"/>
      <g transform={'translate('+end.x+' '+end.y+')'} stroke="#242844" strokeWidth="3"><path d="M0 0V-26L20-19 0-11" fill="#ffb72b"/><circle r="4" fill="white"/></g>
    </g>
  </svg>;
}
