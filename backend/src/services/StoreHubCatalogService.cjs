'use strict';

const { mapProductMediaUrls } = require('../utils/productMediaUrls.cjs');
const { isCanonicalProductCategory, normalizeProductCategory } = require('../constants/productCategories.cjs');

class StoreHubCatalogError extends Error {
    constructor(message,status=500,code=null) { super(message); this.status=status; this.code=code; }
}

function validGtin(value) {
    if (value == null || value === '') return true;
    if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)) return false;
    const body=value.slice(0,-1);
    let sum=0,weight=3;
    for(let index=body.length-1;index>=0;index-=1){sum+=Number(body[index])*weight;weight=weight===3?1:3;}
    return (10-(sum%10))%10===Number(value.at(-1));
}

class StoreHubCatalogService {
    constructor({repository, uploadFile, uuid}) {
        this.repository=repository;
        this.uploadFile=uploadFile;
        this.uuid=uuid;
    }

    validate(input,{creating=false}={}) {
        const originalPrice = input?.originalPrice === '' || input?.originalPrice == null
            ? null : Number(input.originalPrice);
        const discountPercent = input?.discountPercent === '' || input?.discountPercent == null
            ? 0 : Number(input.discountPercent);
        // Discount % is authoritative. Never persist an independently supplied
        // final price that contradicts the advertised percentage.
        const finalPrice = originalPrice == null
            ? null
            : Math.round(originalPrice * (100 - discountPercent)) / 100;
        const stockQuantity = Number(input?.stockQuantity ?? 0);
        const escrowFeePercent = Number(input?.escrowFeePercent ?? 2.5);
        const specifications = Array.isArray(input?.specifications) ? input.specifications : [];
        const variants = Array.isArray(input?.variants) ? input.variants : [];
        const images = Array.isArray(input?.images) ? input.images.map((url) => String(url).trim()).filter(Boolean).slice(0, 15) : [];
        const product={
            sku:creating?String(input?.sku??'').trim():undefined,
            name:String(input?.name??'').trim(),
            description:String(input?.description??'').trim()||null,
            category:String(input?.category??'').trim(),
            barcode:String(input?.barcode??'').trim()||null,
            gtin:String(input?.gtin??'').trim()||null,
            images,
            specifications,
            variants,
            stockQuantity,
            originalPrice,
            discountPercent,
            finalPrice,
            escrowFeePercent,
        };
        if(creating&&(!product.sku||product.sku.length>64))throw new StoreHubCatalogError('A Business SKU of 1 to 64 characters is required.',400,'INVALID_SKU');
        if(!product.name||product.name.length>200)throw new StoreHubCatalogError('Catalog product name must be between 1 and 200 characters.',400,'INVALID_NAME');
        if(!product.category||product.category.length>100)throw new StoreHubCatalogError('Catalog category must be between 1 and 100 characters.',400,'INVALID_CATEGORY');
        if(!isCanonicalProductCategory(product.category)) {
            if (creating) throw new StoreHubCatalogError('Choose one of the supported TrustNest product categories.',400,'INVALID_CATEGORY');
            product.category = normalizeProductCategory(product.category);
        } else {
            product.category = normalizeProductCategory(product.category);
        }
        if(product.description&&product.description.length>4000)throw new StoreHubCatalogError('Catalog description cannot exceed 4,000 characters.',400,'INVALID_DESCRIPTION');
        if(product.barcode&&product.barcode.length>128)throw new StoreHubCatalogError('Barcode cannot exceed 128 characters.',400,'INVALID_BARCODE');
        if(product.gtin&&!validGtin(product.gtin))throw new StoreHubCatalogError('GTIN must be a valid 8, 12, 13, or 14 digit check-digit value.',400,'INVALID_GTIN');
        if(!Number.isInteger(stockQuantity)||stockQuantity<0)throw new StoreHubCatalogError('Stock quantity must be a non-negative integer.',400,'INVALID_STOCK');
        if(originalPrice!==null&&(!Number.isFinite(originalPrice)||originalPrice<0))throw new StoreHubCatalogError('Original price must be a non-negative number.',400,'INVALID_ORIGINAL_PRICE');
        if(!Number.isInteger(discountPercent)||discountPercent<0||discountPercent>100)throw new StoreHubCatalogError('Discount must be between 0 and 100.',400,'INVALID_DISCOUNT');
        if(originalPrice===null&&discountPercent>0)throw new StoreHubCatalogError('An original price is required when a discount is set.',400,'INVALID_DISCOUNT_PRICE');
        if(finalPrice!==null&&(!Number.isFinite(finalPrice)||finalPrice<0||originalPrice===null||finalPrice>originalPrice))throw new StoreHubCatalogError('Final price must be valid and cannot exceed the original price.',400,'INVALID_FINAL_PRICE');
        if(!Number.isFinite(escrowFeePercent)||escrowFeePercent<0)throw new StoreHubCatalogError('Escrow fee must be a non-negative number.',400,'INVALID_ESCROW_FEE');
        if(specifications.length>60||variants.length>60)throw new StoreHubCatalogError('Specifications and variants cannot exceed 60 entries each.',400,'INVALID_PRODUCT_DETAILS');
        return product;
    }

    async list({businessId,includeInactive=false}) {
        if(!businessId)throw new StoreHubCatalogError('Business context is required.',403,'BUSINESS_REQUIRED');
        const products = await this.repository.list(businessId,{includeInactive});
        return {products:products.map((product)=>({...product,
            category:normalizeProductCategory(product.category),
            final_price:product.original_price == null ? null : Math.round(Number(product.original_price) * (100 - Number(product.discount_percent))) / 100,
            images:mapProductMediaUrls(product.images),
        }))};
    }

    async create({businessId,actorId,body,files=[]}) {
        const product=this.validate(body,{creating:true});
        if(files.length){
            if (!this.uploadFile || !this.uuid) throw new StoreHubCatalogError('Catalog image storage is unavailable.',503,'IMAGE_STORAGE_UNAVAILABLE');
            if (files.length > 15) throw new StoreHubCatalogError('A catalog product can have at most 15 images.',400,'TOO_MANY_IMAGES');
            const uploadedImages=[];
            for(const file of files){
                const imageUrl=await this.uploadFile(file.buffer,file.mimetype,
                    `products/catalog/${businessId}/${this.uuid()}`);
                if(typeof imageUrl!=='string'||!imageUrl.trim()) throw new StoreHubCatalogError('A catalog image could not be stored.',502,'IMAGE_UPLOAD_FAILED');
                uploadedImages.push(imageUrl);
            }
            product.images=uploadedImages;
        }
        try{
            const created = await this.repository.create({businessId,actorId,product});
            return {product:{...created,category:normalizeProductCategory(created.category),images:mapProductMediaUrls(created.images)}};
        }
        catch(error){if(error?.code==='23505')throw new StoreHubCatalogError('This SKU, barcode, or GTIN is already used by a catalog product in this Business.',409,'CATALOG_IDENTIFIER_CONFLICT');throw error;}
    }

    async update({businessId,actorId,productId,body}) {
        const product=this.validate(body);
        const updated=await this.repository.update({businessId,actorId,productId,product});
        if(!updated)throw new StoreHubCatalogError('Catalog product not found in this Business.',404,'CATALOG_PRODUCT_NOT_FOUND');
        return {product:{...updated,category:normalizeProductCategory(updated.category),images:mapProductMediaUrls(updated.images)}};
    }

    async setStatus({businessId,actorId,productId,status}) {
        const normalized=String(status??'').toUpperCase();
        if(!['ACTIVE','INACTIVE'].includes(normalized))throw new StoreHubCatalogError('Catalog status must be ACTIVE or INACTIVE.',400,'INVALID_STATUS');
        const product=await this.repository.setStatus({businessId,actorId,productId,status:normalized});
        if(!product)throw new StoreHubCatalogError('Catalog product not found in this Business.',404,'CATALOG_PRODUCT_NOT_FOUND');
        return {product:{...product,category:normalizeProductCategory(product.category),images:mapProductMediaUrls(product.images)}};
    }

    async uploadImages({businessId,actorId,productId,files}) {
        if (!this.uploadFile || !this.uuid) throw new StoreHubCatalogError('Catalog image storage is unavailable.',503,'IMAGE_STORAGE_UNAVAILABLE');
        const urls=[];
        for (const file of files) {
            urls.push(await this.uploadFile(file.buffer,file.mimetype,`products/catalog/${businessId}/${productId}/${Date.now()}-${this.uuid()}`));
        }
        const product=await this.repository.addImages({businessId,actorId,productId,images:urls});
        if(!product)throw new StoreHubCatalogError('Catalog product not found in this Business.',404,'CATALOG_PRODUCT_NOT_FOUND');
        return {product:{...product,category:normalizeProductCategory(product.category),images:mapProductMediaUrls(product.images)}};
    }
}

module.exports={StoreHubCatalogError,StoreHubCatalogService,validGtin};
