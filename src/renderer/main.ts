import './style.css';
import './sidebar.css';
import { start } from './editor';
import { loadMathJax } from './render/math';
import { installSidebar } from './sidebar';

loadMathJax();
start();
if (!new URLSearchParams(location.search).has('headless')) installSidebar(window.api);
