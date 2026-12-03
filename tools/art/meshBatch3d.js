import * as T from '../../game/vendor/three.module.min.js';

const cube = new T.BoxGeometry(1,1,1);
const cylinders = new Map(), sphere = new T.SphereGeometry(1,18,12);
const transform = new T.Object3D();
const point = new T.Vector3(), normal = new T.Vector3(), tint = new T.Color(), up = new T.Vector3(0,1,0);
const normals = new T.Matrix3();

export function batch() {
  const groups = new Map();
  function append(material, color, vertices, indices, uvs, faceNormals, colors) {
    let g = groups.get(material);
    if (!g) groups.set(material, g = {p:[], n:[], c:[], u:[], i:[]});
    const offset = g.p.length / 3;
    tint.set(color);
    for (let i=0;i<vertices.length;i+=3) {
      g.p.push(vertices[i],vertices[i+1],vertices[i+2]);
      if(colors)g.c.push(colors[i],colors[i+1],colors[i+2]);else g.c.push(tint.r,tint.g,tint.b);
      if (faceNormals) g.n.push(faceNormals[i],faceNormals[i+1],faceNormals[i+2]);
      g.u.push(uvs?.[i/3*2] || 0, uvs?.[i/3*2+1] || 0);
    }
    for (const i of indices) g.i.push(offset+i);
  }
  function shape(material,color,geometry) {
    transform.updateMatrix();
    normals.getNormalMatrix(transform.matrix);
    const attr=geometry.attributes, vertices=[], faceNormals=[];
    for (let i=0;i<attr.position.count;i++) {
      point.fromBufferAttribute(attr.position,i).applyMatrix4(transform.matrix);
      normal.fromBufferAttribute(attr.normal,i).applyNormalMatrix(normals);
      vertices.push(point.x,point.y,point.z);
      faceNormals.push(normal.x,normal.y,normal.z);
    }
    append(material,color,vertices,geometry.index?.array || vertices.map((_,i)=>i).slice(0,vertices.length/3),attr.uv?.array,faceNormals);
  }
  function place(x,y,z,w,h,l,rx=0,ry=0,rz=0) {
    transform.position.set(x,y,z);
    transform.scale.set(w,h,l);
    transform.rotation.set(rx,ry,rz,'YXZ');
  }
  function box(m,c,x,y,z,w,h,l,rx=0,ry=0,rz=0) {
    place(x,y,z,w,h,l,rx,ry,rz);
    shape(m,c,cube);
  }
  function tube(m,c,a,b,r1,r2=r1,sides=8) {
    const dir = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
    const key = sides+'|'+r2/r1;
    if (!cylinders.has(key)) cylinders.set(key,new T.CylinderGeometry(r2/r1,1,1,sides));
    place((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r1,dir.length(),r1);
    transform.quaternion.setFromUnitVectors(up,dir.normalize());
    shape(m,c,cylinders.get(key));
  }
  function face(m,c,a,b,d,e,uv=[0,0,1,0,1,1,0,1]) {
    const v=e?[a,b,d,e]:[a,b,d];
    const n=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a))
      .cross(new T.Vector3().fromArray(d).sub(new T.Vector3().fromArray(a))).normalize().toArray();
    append(m,c,v.flat(),e?[0,1,2,0,2,3]:[0,1,2],uv,v.flatMap(()=>n));
  }
  // All vertices on a loft share indices, including at the ring seam. Caps remain separate
  // so the flank catches a continuous highlight and the deck edge keeps its crease.
  function loft(material,color,rings) {
    const sides=rings[0].length, g=new T.BufferGeometry(), indices=[];
    g.setAttribute('position', new T.Float32BufferAttribute(rings.flat(2),3));
    for(let j=1;j<rings.length;j++)for(let i=0;i<sides;i++){
      const a=(j-1)*sides+i,b=(j-1)*sides+(i+1)%sides;
      indices.push(a,b,b+sides,a,b+sides,a+sides);
    }
    g.setIndex(indices);g.computeVertexNormals();
    append(material,color,g.attributes.position.array,indices,null,g.attributes.normal.array);
    for(let i=1;i<sides-1;i++){
      face(material,color,rings[0][0],rings[0][i+1],rings[0][i]);
      const back=rings.at(-1);
      face(material,color,back[0],back[i],back[i+1]);
    }
    g.dispose();
  }
  function ellipsoid(material,color,x,y,z,w,h,l) {
    place(x,y,z,w,h,l);shape(material,color,sphere);
  }
  function build() {
    const root = new T.Group();
    for (const [material,g] of groups) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(g.p,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(g.c,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(g.n,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(g.u,2));
      geo.setIndex(g.i);
      root.add(new T.Mesh(geo,material));
    }
    return root;
  }
  function surface(material,geometry) {
    const a=geometry.attributes;
    append(material,'#fff',a.position.array,geometry.index.array,a.uv?.array,a.normal.array,a.color?.array);
  }
  return {box,tube,face,build,loft,ellipsoid,surface};
}
