import {it, expect} from 'vitest'
import {createRoad} from '../src/core/road'
import {buildRoad, type Segment} from '../src/core/road/route'
import {courseLength} from '../src/config/catalog'
import {configFor,initialRace} from '../src/config/race'

it('夕阳三个赛程各自拥有起点、主题、终点和正确车队',()=>{
  for(const course of ['express','quick','long'] as const){
    const config=configFor(42,'standard',true,{track:'sunset',course,bike:'storm'})
    const road=createRoad(config), s=initialRace(1,config)
    expect(road.length).toBe(courseLength('sunset',course))
    expect(road.length).toBe(config.length)
    expect(road.landmarks?.map(m=>m.zone)).toContain('红岩峡谷')
    expect(road.sample(road.length).zone).toBe('暮色城镇')
    expect(road.repairs).toHaveLength(course==='long'?2:0)
    expect(s.riders[0].bike).toBe('storm')
    expect(new Set(s.riders.slice(1).map(r=>r.bike)).size).toBe(course==='quick'?1:5)
    expect(s.riders[0].rank).toBe(19)
  }
})

it('组装器在赛前报告错误路段和里程',()=>{
  const first:Segment={zone:'发车',length:2000}
  const validate=(seg:Partial<Segment>)=>buildRoad('sunset','express',[first,{zone:'终点',length:2000,...seg}])
  expect(()=>validate({length:1900})).toThrow(/3900 米.*里程/)
  expect(()=>validate({heading:[[0,.3],[2000,0]]})).toThrow(/第2段.*2000 米.*朝向接缝/)
  expect(()=>validate({slope:[[0,0],[8,.1],[2000,0]]})).toThrow(/2008 米.*坡度变化/)
  expect(()=>validate({landing:[1100,1150]})).toThrow(/3100 米.*落地区/)
  expect(()=>validate({width:6})).toThrow(/路宽/)
  expect(()=>configFor(1,'standard',true,{track:'sunset',course:'long',bike:'unknown' as never})).toThrow(/未知/)
})
