import React from 'react';
import PMOAIAgent from '../components/PMOAIAgent';

export default function PMOAgentPage() {
  return (
    <div style={{ height: 'calc(100vh - 100px)', display: 'flex', flexDirection: 'column' }}>
      <PMOAIAgent embedded={true} />
    </div>
  );
}
