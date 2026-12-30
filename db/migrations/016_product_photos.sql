-- Photo clean-up: 102 seed products had a photo that didn't match the product. The replacements are
-- new files (…/P0178-v2), so the old ones keep working until this runs. Only touches products that
-- still have their original seed photo. Keep in step with REPLACED_PHOTOS in shared/seed/generate.ts.
UPDATE products SET image = image || '-v2'
WHERE image LIKE '%/shopeazyyy/products/' || id
  AND id IN (
    'P0001', 'P0003', 'P0007', 'P0008', 'P0016', 'P0017', 'P0018', 'P0019', 'P0022', 'P0023', 'P0024', 'P0025',
    'P0027', 'P0029', 'P0030', 'P0043', 'P0044', 'P0045', 'P0048', 'P0050', 'P0051', 'P0052', 'P0053', 'P0054',
    'P0057', 'P0064', 'P0065', 'P0066', 'P0068', 'P0069', 'P0073', 'P0074', 'P0079', 'P0080', 'P0081', 'P0083',
    'P0088', 'P0089', 'P0090', 'P0094', 'P0095', 'P0105', 'P0106', 'P0108', 'P0110', 'P0111', 'P0112', 'P0113',
    'P0114', 'P0115', 'P0116', 'P0117', 'P0120', 'P0133', 'P0134', 'P0135', 'P0137', 'P0138', 'P0140', 'P0142',
    'P0143', 'P0144', 'P0145', 'P0146', 'P0147', 'P0149', 'P0150', 'P0151', 'P0152', 'P0153', 'P0154', 'P0157',
    'P0159', 'P0160', 'P0161', 'P0162', 'P0166', 'P0172', 'P0173', 'P0174', 'P0177', 'P0178', 'P0179', 'P0187',
    'P0191', 'P0202', 'P0203', 'P0204', 'P0205', 'P0206', 'P0207', 'P0208', 'P0209', 'P0214', 'P0215', 'P0216',
    'P0218', 'P0220', 'P0222', 'P0234', 'P0237', 'P0238'
  );
