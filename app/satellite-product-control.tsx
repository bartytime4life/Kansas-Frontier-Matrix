import { NOAA_SATELLITE_PRODUCTS, isNoaaSatelliteProduct, type NoaaSatelliteProduct } from "./noaa-satellite";

/** One product choice shared by the welcome preview and Explorer. */
export function SatelliteProductControl({ product, onChange, disabled = false }: Readonly<{
  product: NoaaSatelliteProduct;
  onChange: (product: NoaaSatelliteProduct) => void;
  disabled?: boolean;
}>) {
  return <div className="satellite-product-control">
    <label><span>Satellite imagery</span><select aria-label="Satellite imagery product" value={product} disabled={disabled} onChange={event => { if (isNoaaSatelliteProduct(event.target.value)) onChange(event.target.value); }}>
      {Object.entries(NOAA_SATELLITE_PRODUCTS).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
    </select></label>
    <p>{NOAA_SATELLITE_PRODUCTS[product].description}</p>
    <a href="/satellites">Explore more satellite layers →</a>
  </div>;
}
