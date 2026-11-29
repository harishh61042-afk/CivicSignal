import { useEffect, useRef } from 'react';
import { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent, MapMouseEvent, Marker, NavigationControl, Popup } from 'maplibre-gl';
import type { Complaint } from '../api';

export type MapPoint=Pick<Complaint,'id'|'title'|'latitude'|'longitude'|'priorityLevel'|'status'|'reference'> & {isFollowing?:boolean};
type Props={points?:MapPoint[]; value?:{latitude:number;longitude:number}|null; selectable?:boolean; onSelect?:(point:{latitude:number;longitude:number})=>void; className?:string};
const styleUrl=import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';

export function MapView({points=[],value=null,selectable=false,onSelect,className=''}:Props){
  const container=useRef<HTMLDivElement|null>(null);
  const map=useRef<MapLibreMap|null>(null);
  const marker=useRef<Marker|null>(null);
  const onSelectRef=useRef(onSelect);
  onSelectRef.current=onSelect;

  useEffect(()=>{
    if(!container.current)return;
    const instance=new MapLibreMap({container:container.current,style:styleUrl,center:value?[value.longitude,value.latitude]:[0,20],zoom:value?13:1.5,dragRotate:false});
    map.current=instance;
    instance.addControl(new NavigationControl({showCompass:false}),'top-right');
    instance.on('load',()=>{
      instance.addSource('complaints',{type:'geojson',data:{type:'FeatureCollection',features:[]},cluster:true,clusterRadius:44,clusterMaxZoom:13});
      instance.addLayer({id:'clusters',type:'circle',source:'complaints',filter:['has','point_count'],paint:{'circle-color':'#f2d34f','circle-radius':['step',['get','point_count'],18,10,23,30,29],'circle-stroke-width':2,'circle-stroke-color':'#fffefa'}});
      instance.addLayer({id:'cluster-count',type:'symbol',source:'complaints',filter:['has','point_count'],layout:{'text-field':['get','point_count_abbreviated'],'text-font':['Open Sans Semibold','Arial Unicode MS Bold'],'text-size':12},paint:{'text-color':'#292a27'}});
      instance.addLayer({id:'unclustered',type:'circle',source:'complaints',filter:['!', ['has','point_count']],paint:{'circle-color':['match',['get','priority'],'critical','#b93637','high','#d58a28','medium','#99968a','#43846b'],'circle-radius':8,'circle-stroke-width':2,'circle-stroke-color':'#fffefa'}});
      updatePoints();
      if(value) placeMarker(value.longitude,value.latitude);
    });
    instance.on('click',(event:MapMouseEvent)=>{
      if(!selectable)return;
      const point={latitude:Number(event.lngLat.lat.toFixed(6)),longitude:Number(event.lngLat.lng.toFixed(6))};
      onSelectRef.current?.(point);placeMarker(point.longitude,point.latitude);
    });
    instance.on('click','clusters',(event:MapLayerMouseEvent)=>{
      const feature=instance.queryRenderedFeatures(event.point,{layers:['clusters']})[0];
      const clusterId=feature?.properties?.cluster_id;
      const source=instance.getSource('complaints') as GeoJSONSource|undefined;
      if(clusterId!==undefined&&source)void source.getClusterExpansionZoom(Number(clusterId)).then((zoom)=>{if(zoom&&feature?.geometry.type==='Point')instance.easeTo({center:feature.geometry.coordinates as [number,number],zoom});}).catch(()=>undefined);
    });
    instance.on('click','unclustered',(event:MapLayerMouseEvent)=>{
      const feature=event.features?.[0];
      if(feature?.geometry.type!=='Point')return;
      const props=feature.properties??{};
      new Popup({offset:12}).setLngLat(feature.geometry.coordinates as [number,number]).setHTML(`<strong>${escapeHtml(String(props.reference??''))}</strong><br>${escapeHtml(String(props.title??''))}<br><span>${escapeHtml(String(props.status??''))} · ${escapeHtml(String(props.priority??''))}</span>`).addTo(instance);
    });
    instance.on('mouseenter','clusters',()=>{instance.getCanvas().style.cursor='pointer';});
    instance.on('mouseleave','clusters',()=>{instance.getCanvas().style.cursor='';});
    instance.on('mouseenter','unclustered',()=>{instance.getCanvas().style.cursor='pointer';});
    instance.on('mouseleave','unclustered',()=>{instance.getCanvas().style.cursor='';});
    return ()=>{marker.current?.remove();instance.remove();map.current=null;};
  // The map instance remains stable; changed data and callbacks are handled by refs.
  },[selectable]);

  useEffect(()=>{updatePoints();},[points]);
  useEffect(()=>{if(value&&map.current){placeMarker(value.longitude,value.latitude);map.current.easeTo({center:[value.longitude,value.latitude],zoom:14,duration:350});}},[value?.latitude,value?.longitude]);

  function updatePoints(){
    const instance=map.current;
    if(!instance||!instance.isStyleLoaded()||!instance.getSource('complaints'))return;
    const data={type:'FeatureCollection' as const,features:points.filter((point)=>Number.isFinite(point.longitude)&&Number.isFinite(point.latitude)).map((point)=>({type:'Feature' as const,geometry:{type:'Point' as const,coordinates:[point.longitude,point.latitude]},properties:{id:point.id,title:point.title,reference:point.reference,status:point.status,priority:point.priorityLevel}}))};
    (instance.getSource('complaints') as GeoJSONSource).setData(data);
  }
  function placeMarker(longitude:number,latitude:number){
    if(!map.current)return;
    marker.current?.remove();
    marker.current=new Marker({color:'#d9bd43'}).setLngLat([longitude,latitude]).addTo(map.current);
  }
  return <div className={`map-frame ${className}`}><div ref={container} className="map-canvas" aria-label={selectable?'Select a location by clicking the map':'Map of reported public issues'} role="application" />{selectable&&<div className="map-help">Click the map to place the report pin. You can also enter coordinates below.</div>}</div>;
}

function escapeHtml(value:string){return value.replace(/[&<>"']/g,(character)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]??character));}
