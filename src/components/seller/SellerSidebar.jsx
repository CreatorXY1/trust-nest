import { NavLink } from 'react-router-dom';

const navSections = [
  {
    title: 'Management',
    links: [
      { to: '/seller/dashboard', label: 'Dashboard', icon: 'ti-layout-dashboard' },
      { to: '/seller/products', label: 'Products', icon: 'ti-package' },
      { to: '/seller/orders', label: 'Orders', icon: 'ti-shopping-cart' },
    ],
  },
  {
    title: 'Insights',
    links: [
      { to: '#', label: 'Customers', icon: 'ti-users' },
      { to: '/seller/analytics', label: 'Analytics', icon: 'ti-chart-bar' },
      { to: '/seller/settings', label: 'Settings', icon: 'ti-settings' },
    ],
  },
];

export default function SellerSidebar() {
  return (
    <aside className="md-sidebar">
      <nav className="md-sidebar__nav" aria-label="Seller navigation">
        {navSections.map((section, sectionIdx) => (
          <div key={section.title}>
            <div
              className={`md-sidebar__section-title${sectionIdx > 0 ? ' md-sidebar__section-title--spaced' : ''}`}
            >
              {section.title}
            </div>
            {section.links.map((link) => (
              <NavLink
                key={link.to + link.label}
                to={link.to}
                end={link.to === '/seller/dashboard'}
                className={({ isActive }) =>
                  `md-sidebar__link${isActive ? ' md-sidebar__link--active' : ''}`
                }
              >
                <i className={`ti ${link.icon}`} />
                <span>{link.label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
