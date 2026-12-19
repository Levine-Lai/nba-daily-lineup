// @ts-nocheck
import React from 'react';
import {createRoot} from 'react-dom/client';
import Home from './Dashboard';
import {loadModel} from './data.mjs';
import './dashboard.css';
const params=new URLSearchParams(window.location.search);
const root=document.getElementById('root');
const page=params.get('view')==='bo5'
 ? import('./Bo5').then(({default:Bo5})=><Bo5/>)
 : loadModel(params.get('date')||undefined).then(initial=><Home initial={initial}/>);
page.then(content=>createRoot(root).render(content)).catch(error=>{root.textContent='数据读取失败，刷新页面重试。'+error.message;});
