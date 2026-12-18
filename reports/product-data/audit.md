# Product catalogue audit

Created 2026-12-18 from 377 live products (343 retail, 34 wholesale). Dry run: no database record has been changed.

- Findings: 1695 (970 low, 684 medium, 41 high)
- Products with a high or medium finding: 377
- Corrections proposed: 432 on 370 products
- Questions only the owner can answer: 22

Every finding is in audit.csv. Every proposed change, with the value before and after, is in migration-plan.json.

## Findings

| Area | Code | Severity | Products |
|---|---|---|---|
| description | description-missing | medium | 377 |
| stock | stock-untracked | low | 377 |
| images | images-fewer | low | 300 |
| SKU | sku-duplicate | medium | 261 |
| pack quantity | pack-unknown | low | 179 |
| category | category-check | low | 46 |
| original price | original-price-wholesale | low | 27 |
| original price | original-price-invalid | low | 26 |
| variants | variants-missing | high | 22 |
| original price | original-price-missing | medium | 19 |
| stock | sold-out | high | 9 |
| pack quantity | pack-missing | medium | 9 |
| name | name-long | low | 9 |
| duplicates | duplicate-name | medium | 8 |
| classification | channel-wrong | high | 6 |
| name | name-untidy | low | 6 |
| pack quantity | pack-unknown | medium | 5 |
| pack quantity | pack-contradiction | high | 3 |
| original price | original-price-check | medium | 2 |
| images | image-shared | medium | 2 |
| pack quantity | pack-options | high | 1 |
| size and capacity | capacity-contradiction | medium | 1 |

## Corrections waiting for approval

| Group | Products |
|---|---|
| description | 367 |
| variants | 22 |
| original-price | 19 |
| sold-out | 9 |
| wholesale-pack | 9 |
| channel | 6 |

### variants

| Product | Field | Now | After |
|---|---|---|---|
| 6 oz Foam Cups Disposable – White Cups for Hot & Cold Beverages, Lightweight Insulated Drinking Cups for Tea, Coffee, Juice, Party & Office Use | variants | empty | 25 pcs AED 14.00 (25 pcs)<br>50 pcs AED 18.00 (50 pcs)<br>100 pcs AED 24.00 (100 pcs)<br>500 pcs AED 57.00 (500 pcs) |
| 7 Inch Bio-Degradable Plates – Eco-Friendly Round Serving Plates for Food, Strong & Lightweight Plates for Parties, Catering, Picnics & Daily Use available in 10,25,50 pcs | variants | empty | 10 pcs AED 27.00 (10 pcs)<br>25 pcs AED 32.00 (25 pcs)<br>50 pcs AED 41.00 (50 pcs) |
| 8 oz Paper Cups – 50 Pcs \| Premium Quality Black Color | variants | empty | Orange AED 10.00<br>Black AED 13.00 |
| Bio-Degradable Eco friendly Leak proof, Premium Quality Garbage bags 80 x110 CM | variants | empty | 67 gallons AED 12.00<br>57 gallon AED 10.00 |
| Biodegradable Plate 7-inch – 25 Pieces | variants | empty | 7 inch AED 23.00<br>9 inch AED 24.00<br>10 inch AED 25.00 |
| Biriyani Bucket Container 5 kg white Pack Of 5 Pcs | variants | empty | 2 kg AED 20.00<br>1 kg AED 18.00<br>500 ml AED 15.00<br>5 kg AED 24.00 sold out |
| Bubble Wrap Roll – Air Bubble Packing Sheet for Safe Packaging, Protective Wrap for Fragile Items, Moving, Shipping & Storage | variants | empty | 75cm*10cm AED 15.00<br>2.5m*105m AED 18.00 |
| CHILLEX Premium Cooler box, Red and White, 66L, 32L, 10L, 5L Capacity, Insulated Ice Storage Containers | variants | empty | 5L AED 25.00<br>10L AED 45.00<br>32L AED 75.00<br>66L AED 120.00 |
| Eco Plastic Zipper Bags \| Double Zip Lock \| Extra Thick & Biodegradable \| Reusable, Leak-Proof Food Storage & Freezer Bags for Kitchen, Meal Prep, Travel & Organization | variants | empty | 30*40 / Clear AED 19.00<br>18*21 / Clear AED 18.00<br>27*30 / Clear AED 14.00 |
| Golden colour kettle 1 L Tea Kettle for Stove Top is a stylish and functional kettle | variants | empty | 1.5 l AED 28.00<br>1 l AED 25.00<br>2 l AED 34.00 |
| Ideal Pack 50pcs Pink Organza Bags, 5x7 cm | variants | empty | Pink AED 34.00<br>Purple AED 34.00 |
| Ideal Pack Black Gift Box with Window | variants | empty | small AED 9.00<br>medium AED 11.00<br>large AED 14.00 |
| Ideal Pack Kraft Gift Paper Bags( pack of 10) | variants | empty | Green AED 13.00<br>White AED 13.00<br>Yellow AED 13.00 |
| Kraft Mini Rectangular Containers – 150ML (10 Pcs) | variants | empty | 250 ml AED 17.00<br>150 ml AED 15.00 |
| Kraft Paper Boat Trays – 15 PCS | variants | empty | small AED 16.00<br>medium AED 18.00<br>large AED 18.00 |
| Kraft Paper Salad Bowls with Lids – 5 PCS Eco-Friendly Disposable Salad Containers | variants | empty | 750 ML AED 14.00<br>1000 ML AED 17.00<br>1300 ML AED 21.00 |
| Mojito Glass 400 ML With Straw Set Tall Highball Cocktail Glasses | variants | empty | Red AED 11.00<br>Orange AED 11.00<br>Purple AED 11.00<br>Green AED 11.00 |
| Nakoda Coco Round Shape Plastic Storage Basket with Lid | variants | empty | Brown AED 14.00<br>Grey AED 14.00 |
| Premium 200ml Transparent Plastic Bottle with Black  Cap Pack of 10 | variants | empty | 500 ml AED 8.00<br>1 l AED 10.00<br>330 ml AED 7.00<br>1.5 l AED 14.00 |
| Premium Juice Dispenser – 11L BPA-Free | variants | empty | small AED 29.00<br>medium AED 49.00 |
| Premium  Microfiber Cleaning Towels – Soft, Lint-Free & Absorbent | variants | empty | Green AED 9.00<br>Purple AED 9.00<br>Yellow AED 9.00<br>Blue AED 9.00<br>Pink AED 9.00 |
| Premium Plastic Bucket with Lid – 20L Capacity | variants | empty | Blue AED 22.00<br>Yellow AED 23.00<br>Brown AED 24.00 |

### original-price

| Product | Field | Now | After |
|---|---|---|---|
| Aluminium Container 83120 50 PCS | compare_at_price | empty | 27 |
| disposable Aluminium Foil food Container with lid 83120 | compare_at_price | empty | 30 |
| Aluminium Foil 450 MM 2 kg | compare_at_price | empty | 35 |
| Aluminium Pot With lid 22 CM 5 Pieces | compare_at_price | empty | 15 |
| Aluminium Pot With Lid 29CM 5 pieces | compare_at_price | empty | 35 |
| Black Base 3-Compartment Round Container 48 oz 10 Pieces | compare_at_price | empty | 15 |
| Buy 1 get 1 free buy fabric softener/ liquid detergent | compare_at_price | empty | 35 |
| HD Plastic Clear Knife 50 Pieces | compare_at_price | empty | 15 |
| HD Plastic Clear Spoon 50 Pieces | compare_at_price | empty | 15 |
| Heavy Duty Scouring Sponge Pads for Kitchen | compare_at_price | empty | 8 |
| Kraft Gift Paper Bag 43 x 33 x 33 1 Piece | compare_at_price | empty | 5 |
| Kraft Paper Salad Bowl 750 ML 5 PCS | compare_at_price | empty | 16 |
| Kraft Paper Salad Bowl 1000 ml - 5 PCS | compare_at_price | empty | 20 |
| PET Clear Juice Cup 10 OZ 50 Pieces | compare_at_price | empty | 30 |
| PET Clear Juice Cup 14 OZ 50 Pieces | compare_at_price | empty | 30 |
| Plastic Heavy Duty Clear Fork 50 Pieces | compare_at_price | empty | 15 |
| Round Popcorn Tub 32 OZ 25 PCS | compare_at_price | empty | 18 |
| Round Popcorn Tub 46 OZ 25 PCS | compare_at_price | empty | 19 |
| Single Wall Paper Cup with Lid, 8oz, Pack of 10pcs, Multicolor | compare_at_price | empty | 10 |

### sold-out

| Product | Field | Now | After |
|---|---|---|---|
| 1.5 Litre Skippar Plastic Storage Container with Flip lock lid, Storing dry food, Pulses and Spices, Sugar Container | stock | empty | 0 |
| 1.5 Litre Skippar Plastic Storage Container with Flip lock lid, Storing dry food, Pulses and Spices, Sugar Container | in_stock | true | false |
| Crystal Pet Fridge Bottle Set 1000 Ml | stock | empty | 0 |
| Crystal Pet Fridge Bottle Set 1000 Ml | in_stock | true | false |
| PAPER CUP 8 OZ DISPOSABLE CUP PACK OF [50 PCS] | stock | empty | 0 |
| PAPER CUP 8 OZ DISPOSABLE CUP PACK OF [50 PCS] | in_stock | true | false |
| Printed Iftar Box 31x24x7 Brown – Convenient and Stylish Box for Iftar Meals 10 PCS | stock | empty | 0 |
| Printed Iftar Box 31x24x7 Brown – Convenient and Stylish Box for Iftar Meals 10 PCS | in_stock | true | false |
| Printed Iftar Box 31x24x7 – Convenient and Stylish Box for Iftar Meals 10 PCS | stock | empty | 0 |
| Printed Iftar Box 31x24x7 – Convenient and Stylish Box for Iftar Meals 10 PCS | in_stock | true | false |
| Printed Iftar Box Brown – Convenient and Stylish Box for Iftar Meals 10 PCS | stock | empty | 0 |
| Printed Iftar Box Brown – Convenient and Stylish Box for Iftar Meals 10 PCS | in_stock | true | false |
| Suse Pan with Lid - Hign Quality non - Stick Cookware 16 CM (18) | stock | empty | 0 |
| Suse Pan with Lid - Hign Quality non - Stick Cookware 16 CM (18) | in_stock | true | false |
| Triangular Multilayers Storage Coat Rack - 55 x 42 x 160 CM | stock | empty | 0 |
| Triangular Multilayers Storage Coat Rack - 55 x 42 x 160 CM | in_stock | true | false |
| Waterproof Rain Coat for Adults – Lightweight & Portable Hooded Raincoat with Long Sleeves | stock | empty | 0 |
| Waterproof Rain Coat for Adults – Lightweight & Portable Hooded Raincoat with Long Sleeves | in_stock | true | false |

### wholesale-pack

| Product | Field | Now | After |
|---|---|---|---|
| 2-Compartment Black Microwavable Containers – Wholesale | wholesale.unitsPerCarton | empty | 250 |
| 2-Compartment PP Black Microwavable Containers – Bulk | wholesale.unitsPerCarton | empty | 300 |
| 3-Compartment Black Microwavable Containers – Wholesale | wholesale.unitsPerCarton | empty | 250 |
| Black Round Microwavable Bowls with Lids – Bulk Supply | wholesale.unitsPerCarton | empty | 150 |
| Disposable 2-Cup Holders (Eco-Friendly) – Wholesale Bulk | wholesale.unitsPerCarton | empty | 400 |
| Imported 4-Compartment PP Black Microwavable Containers | wholesale.unitsPerCarton | empty | 400 |
| Round Transparent Microwavable Bowls with Lids – Bulk 2 Sizes | wholesale.unitsPerCarton | empty | 500 |
| Single Compartment Microwavable Containers – Wholesale | wholesale.unitsPerCarton | empty | 250 |
| White PP Microwavable Bowls with Lids – 3 Sizes Wholesale | wholesale.unitsPerCarton | empty | 1000 |

### channel

| Product | Field | Now | After |
|---|---|---|---|
| 1.6 oz PET Oval Sauce Cups with Hinged Lid – 252 pcs Carton | channel | retail | wholesale |
| 2-Compartment 32 oz Black Microwavable Containers – 150 Pack | channel | retail | wholesale |
| Extra Large Disposable Catering Containers with Lid – 300 Pack | channel | retail | wholesale |
| Imported 4-Compartment PP Black Microwavable Containers | channel | retail | wholesale |
| Large Biodegradable Delivery Containers with Lid – 300 Pack | channel | retail | wholesale |
| Rectangular Microwavable Food Containers – 6 Sizes – 150 Pack | channel | retail | wholesale |

## Questions for the owner

Nothing is changed for these until they are answered.

| Product | About | Question |
|---|---|---|
| 1.5 Litre Skippar Plastic Storage Container with Flip lock lid, Storing dry food, Pulses and Spices, Sugar Container | description | The original description claims a certification (FDA, ISO or similar). It is only copied if you can prove it. |
| 1.6 oz PET Oval Sauce Cups with Hinged Lid – 252 pcs Carton | pack quantity | Is one pack 252 pieces (name) or 1200 (original description)? |
| 1.6 oz PET Oval Sauce Cups with Hinged Lid – 252 pcs Carton | description | The original description gives another pack size (1200) than the name, so it isn’t copied. |
| 6.5 oz Clear Round Design Bowls with Lids – 1000 Pack Bulk | pack quantity | Is one pack 1000 pieces (name) or 500 (original description)? |
| 6.5 oz Clear Round Design Bowls with Lids – 1000 Pack Bulk | description | The original description gives another pack size (500) than the name, so it isn’t copied. |
| Black Base Cake Container 12 Inch with Clear Lids 1 Pieces | description | The original description gives another pack size (50) than the name, so it isn’t copied. |
| Black Base Rectangular Food Containers with Lids – 28 oz \| 5 Pack | description | The original description gives another pack size (2) than the name, so it isn’t copied. |
| Black Base Rectangular Food Containers with Lids – 5 Pack \| 12 oz | description | The original description gives another pack size (1) than the name, so it isn’t copied. |
| Black Garbage Bags – 80 x 110 cm \| 20 Pieces | description | The original description gives another pack size (10) than the name, so it isn’t copied. |
| Bubble Wrap Roll – Air Bubble Packing Sheet for Safe Packaging, Protective Wrap for Fragile Items, Moving, Shipping & Storage | variants | Check this option’s size: 75cm*10cm, 2.5m*105m. |
| Clear Rectangular Microwavable Containers – 5 Sizes Bulk | pack quantity | How many pieces are in one pack? The original store doesn’t say, or gives several sizes. |
| Clear Round Sauce Cups with Hinged Lid (1/2/4 oz) – Bulk | pack quantity | How many pieces are in one pack? The original store doesn’t say, or gives several sizes. |
| Crystal Pet Fridge Bottle Set 1000 Ml | description | The original description claims a certification (FDA, ISO or similar). It is only copied if you can prove it. |
| Hair Net (Bouffant) White Color 100 Pieces | original price | Is AED 100.00 really the original price, with AED 14.00 as the selling price? |
| Plastic White Rectangular Tray V2 | original price | Is AED 65.00 really the original price, with AED 10.00 as the selling price? |
| Premium 200ml Transparent Plastic Bottle with Black  Cap Pack of 10 | name | The name says 200 ml, but the options in the original store are 500 ml, 1 l, 330 ml, 1.5 l. What should the name say? |
| Printed Chicken & Popcorn Buckets – Wholesale Dubai | pack quantity | How many pieces are in one pack? The original store doesn’t say, or gives several sizes. |
| Rectangular Black Sushi Trays with PET Lids – Wholesale | pack quantity | How many pieces are in one pack? The original store doesn’t say, or gives several sizes. |
| Silver Plastic Spoons – 25PCS | description | The original description gives another pack size (100) than the name, so it isn’t copied. |
| Wholesale 2 oz Sauce Cups with Lids – 2000 Units Bulk | pack quantity | Is one pack 2000 pieces (name) or 1000 (original description)? |
| Wholesale 2 oz Sauce Cups with Lids – 2000 Units Bulk | description | The original description gives another pack size (1000) than the name, so it isn’t copied. |
| Wholesale PET Rectangular Containers – 5 Sizes Available | pack quantity | How many pieces are in one pack? The original store doesn’t say, or gives several sizes. |
