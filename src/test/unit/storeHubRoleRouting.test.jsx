import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { StoreHubRoleLayout } from '../../components/layout/StoreHubRoleLayout';

const {useAuthMock}=vi.hoisted(()=>({useAuthMock:vi.fn()}));
vi.mock('../../context/AuthContext',()=>({useAuth:()=>useAuthMock()}));

function renderRoleRoutes(initialPath) {
  return render(<MemoryRouter initialEntries={[initialPath]}><Routes>
    <Route element={<StoreHubRoleLayout role="manager"/>}><Route path="/manager" element={<p>Manager workspace</p>}/></Route>
    <Route element={<StoreHubRoleLayout role="seller"/>}><Route path="/seller/dashboard" element={<p>Seller workspace</p>}/></Route>
    <Route element={<StoreHubRoleLayout role="delivery"/>}><Route path="/delivery" element={<p>Delivery workspace</p>}/></Route>
  </Routes></MemoryRouter>);
}

describe('Store Hub role-specific interface routing',()=>{
  beforeEach(()=>useAuthMock.mockReturnValue({loading:false,isAuthenticated:true,storeHubContext:{accessMode:'OPERATIONAL',interface:'seller'}}));

  it('routes a Seller away from Manager pages to only the Seller interface',async()=>{
    renderRoleRoutes('/manager');
    expect(await screen.findByText('Seller workspace')).toBeInTheDocument();
    expect(screen.queryByText('Manager workspace')).not.toBeInTheDocument();
  });

  it('routes a Delivery Worker away from both Manager and Seller interfaces',async()=>{
    useAuthMock.mockReturnValue({loading:false,isAuthenticated:true,storeHubContext:{accessMode:'OPERATIONAL',interface:'delivery'}});
    renderRoleRoutes('/manager');
    expect(await screen.findByText('Delivery workspace')).toBeInTheDocument();
    expect(screen.queryByText('Manager workspace')).not.toBeInTheDocument();
    expect(screen.queryByText('Seller workspace')).not.toBeInTheDocument();
  });

  it('routes a Manager away from Seller and Delivery interfaces',async()=>{
    useAuthMock.mockReturnValue({loading:false,isAuthenticated:true,storeHubContext:{accessMode:'OPERATIONAL',interface:'manager'}});
    renderRoleRoutes('/seller/dashboard');
    expect(await screen.findByText('Manager workspace')).toBeInTheDocument();
    expect(screen.queryByText('Seller workspace')).not.toBeInTheDocument();
    expect(screen.queryByText('Delivery workspace')).not.toBeInTheDocument();
  });
});
