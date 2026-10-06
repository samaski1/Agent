import { Link } from 'react-router-dom';
import RAIDRegister from './RAIDRegister';
export default function Dependencies() { return <><p className="pmo-muted">Review calculated downstream impacts in <Link to="/planning">Schedule & Capacity</Link>.</p><RAIDRegister initialTab="dependencies" /></>; }
