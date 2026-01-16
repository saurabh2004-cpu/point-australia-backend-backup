import express from 'express'
import { config } from 'dotenv'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import bodyParser from 'body-parser'


// 
config()
const app = express()

//middlewares
app.use(cors({
    origin: 'http://localhost:5173',
    origin: ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:3001', 'http://localhost:3003', 'http://app.thesocio.in', 'https://thesocio.in', 'https://pointaustralia.com.au', 'https://www.pointaustralia.com.au'],
    credentials: true,
    exposedHeaders: ['Set-Cookie']
}))
app.use(cookieParser())
app.use(express.static('public'))
app.use(bodyParser.json({ limit: '500mb' }));
app.use(express.json({ limit: '500mb' })); // 
app.use(express.urlencoded({ limit: '500mb', extended: true }));

//routes
import adminRoutes from './routes/admin.routes.js'
import userRoutes from './routes/user.routes.js'
import brandRoutes from './routes/brand.routes.js'
import categoryRoutes from './routes/category.routes.js'
import subCategoryRoutes from './routes/subCategory.routes.js'
import badgeRoutes from './routes/badge.routes.js'
import pricingGroupsRoutes from './routes/pricingGroups.routes.js'
import itemBasedDiscountroutes from './routes/itemBasedDiscounts.routes.js'
import taxRoutes from './routes/tax.routes.js'
import deliveryVendorRoutes from './routes/deliveryVendor.routes.js'
import packsTypesRoutes from './routes/packsTypes.routes.js'
import productroutes from './routes/products.routes.js'
import salesOrderroutes from './routes/salesOrder.routes.js'
import pricingGroupsDiscountRoutes from './routes/pricingGroupsDiscounts.route.js'
import netTermsRoutes from './routes/netTerms.routes.js'
import subCategoryTwoRoutes from './routes/subCategoriesTwo.routes.js'
import cartRoutes from './routes/cart.routes.js'
import wishListRoutes from './routes/wishlist.routes.js'
import customerSpecificAmountsRoutes from './routes/customerSepcificAmount.routes.js'
import cardRoutes from './routes/card.routes.js'
import brandPageRoutes from './routes/brandPages.routes.js'
import bulkDiscountsRoutes from './routes/bulkDiscounts.routes.js'
import salesRepRoutes from './routes/salesRep.routes.js'
import productGroupRoutes from './routes/productGroup.routes.js'
import metaDataRoutes from './routes/metaData.routes.js'
import contactUsDataRoutes from './routes/contactUsData.routes.js'
import adminEmailRoutes from './routes/adminEmails.routes.js'
import homeCarouselRoutes from './routes/homeCarousel.routes.js'
import netTermsListRoutes from './routes/netTermsList.routes.js'
import minimumOrderValueRoutes from './routes/minimumnOrderValue.routes.js'


import { S3Client } from '@aws-sdk/client-s3'
import { CloudFrontClient, CreateInvalidationCommand } from "@aws-sdk/client-cloudfront";


export const s3 = new S3Client({
    region: process.env.AWS_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});

export const cloudfrontClient = new CloudFrontClient({ region: process.env.AWS_REGION });

app.use('/api/v1/admin', adminRoutes)

app.use('/api/v1/user', userRoutes)

app.use('/api/v1/brand', brandRoutes)  //done

app.use('/api/v1/category', categoryRoutes)  //done

app.use('/api/v1/subcategory', subCategoryRoutes)

app.use('/api/v1/subcategoryTwo', subCategoryTwoRoutes)

app.use('/api/v1/badge', badgeRoutes) //done

app.use('/api/v1/pricing-groups', pricingGroupsRoutes) //done

app.use('/api/v1/item-based-discount', itemBasedDiscountroutes) //done

app.use('/api/v1/tax', taxRoutes) //done

app.use('/api/v1/delivery-vendor', deliveryVendorRoutes) //done

app.use('/api/v1/packs-types', packsTypesRoutes) //done

app.use('/api/v1/products', productroutes) //done

app.use('/api/v1/sales-order', salesOrderroutes) //done

app.use('/api/v1/pricing-groups-discount', pricingGroupsDiscountRoutes)

app.use('/api/v1/netTerms', netTermsRoutes)

app.use('/api/v1/cart', cartRoutes)

app.use('/api/v1/wishlist', wishListRoutes)

app.use('/api/v1/customer-secific-amounts', customerSpecificAmountsRoutes)

app.use('/api/v1/card', cardRoutes)

app.use('/api/v1/brand-page', brandPageRoutes)

app.use('/api/v1/bulk-discounts', bulkDiscountsRoutes)

app.use('/api/v1/sales-rep', salesRepRoutes)

app.use('/api/v1/product-group', productGroupRoutes)

app.use('/api/v1/meta-data', metaDataRoutes);

app.use('/api/v1/contact-us-data', contactUsDataRoutes);

app.use('/api/v1/admin-emails', adminEmailRoutes)

app.use('/api/v1/home-carousel', homeCarouselRoutes)

app.use('/api/v1/net-terms-list', netTermsListRoutes)

app.use('/api/v1/minimum-order-value', minimumOrderValueRoutes)


export { app }
