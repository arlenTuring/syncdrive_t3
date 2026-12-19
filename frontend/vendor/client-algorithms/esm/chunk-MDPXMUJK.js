function s(o,f,l){if(o.length===0)return 0;let r=l-f,e=o[0];for(let n of o)if(n.sOffset<=r+1e-9)e=n;else break;let t=r-e.sOffset;return e.a+e.b*t+e.c*t*t+e.d*t*t*t}export{s as a};
