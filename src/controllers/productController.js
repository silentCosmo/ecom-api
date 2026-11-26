
const Product = require("../models/Product");
const Category = require("../models/Category");

const escapeRegex = (value) => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// Get products with filtering, search, sorting and pagination
const getProducts = async (req, res, next) => {
  try {
    const {
      search,
      category,
      minPrice,
      maxPrice,
      sort = "newest",
      page = 1,
      limit = 10,
    } = req.query;

    const filter = { status: "active" };
    

    if (search && search.trim()) {
        const safeSearch = escapeRegex(search.trim());

        filter.$or = [
            { name: { $regex: safeSearch, $options: "i" } },
            { description: { $regex: safeSearch, $options: "i" } },
            { sku: { $regex: safeSearch, $options: "i" } },
        ];
    }

    if (category) {
      const selectedCategory = await Category.findById(category);

      if (!selectedCategory) {
        return res.status(404).json({
          success: false,
          message: "Category not found",
        });
      }

      // Include products from this category and all descendants
      const allCategories = await Category.find({ isActive: true })
        .select("_id parent")
        .lean();

      const categoryIds = new Set([category]);

      let changed = true;

      while (changed) {
        changed = false;

        for (const item of allCategories) {
          if (
            item.parent &&
            categoryIds.has(item.parent.toString()) &&
            !categoryIds.has(item._id.toString())
          ) {
            categoryIds.add(item._id.toString());
            changed = true;
          }
        }
      }

      filter.category = { $in: [...categoryIds] };
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      filter.price = {};

      if (minPrice !== undefined) {
        filter.price.$gte = Number(minPrice);
      }

      if (maxPrice !== undefined) {
        filter.price.$lte = Number(maxPrice);
      }

      if (
        Object.values(filter.price).some((value) => !Number.isFinite(value)) ||
        (filter.price.$gte !== undefined && filter.price.$gte < 0) ||
        (filter.price.$lte !== undefined && filter.price.$lte < 0) ||
        (filter.price.$gte !== undefined &&
          filter.price.$lte !== undefined &&
          filter.price.$gte > filter.price.$lte)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid price range",
        });
      }
    }

    const sortOptions = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      price_asc: { price: 1 },
      price_desc: { price: -1 },
      name_asc: { name: 1 },
      name_desc: { name: -1 },
    };

    const sortBy = sortOptions[sort] || sortOptions.newest;

    const parsedPage = Number(page);
    const parsedLimit = Number(limit);

    const pageNumber =
    Number.isInteger(parsedPage) && parsedPage > 0
        ? parsedPage
        : 1;

    const limitNumber =
    Number.isInteger(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, 100)
        : 10;

    const skip = (pageNumber - 1) * limitNumber;

    const [products, total] = await Promise.all([
      Product.find(filter)
        .populate("category", "name")
        .sort(sortBy)
        .skip(skip)
        .limit(limitNumber),
      Product.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      count: products.length,
      total,
      page: pageNumber,
      totalPages: Math.ceil(total / limitNumber),
      products,
    });
  } catch (error) {
    next(error);
  }
};

// Get single product
const getProductById = async (req, res, next) => {
  try {
    const product = await Product.findOne({
      _id: req.params.id,
      status: "active",
    }).populate("category", "name");

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    res.status(200).json({
      success: true,
      product,
    });
  } catch (error) {
    next(error);
  }
};



const createProduct = async (req, res, next) => {
  try {
    const {
      name,
      sku,
      description,
      price,
      salePrice,
      stock,
      category,
    } = req.body;

    if (!name || !sku || price === undefined || !category) {
      return res.status(400).json({
        success: false,
        message: "Name, SKU, price and category are required",
      });
    }

    const categoryExists = await Category.findOne({
      _id: category,
      isActive: true,
    });

    if (!categoryExists) {
      return res.status(400).json({
        success: false,
        message: "Valid active category is required",
      });
    }

    if (
      !Number.isFinite(Number(price)) ||
      Number(price) < 0 ||
      (salePrice !== undefined &&
        salePrice !== null &&
        (!Number.isFinite(Number(salePrice)) ||
          Number(salePrice) < 0 ||
          Number(salePrice) >= Number(price))) ||
      (stock !== undefined &&
        (!Number.isInteger(Number(stock)) || Number(stock) < 0))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid price, sale price or stock value",
      });
    }

    const product = await Product.create({
      name,
      sku,
      description,
      price,
      salePrice,
      stock,
      category,
    });

    res.status(201).json({
      success: true,
      product,
    });
  } catch (error) {
    next(error);
  }
};

// Update product
const updateProduct = async (req, res, next) => {
  try {
    const allowedFields = [
      "name",
      "description",
      "price",
      "salePrice",
      "stock",
      "category",
      "status",
    ];

    const updates = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid fields provided for update",
      });
    }

    if (
      updates.price !== undefined &&
      (!Number.isFinite(Number(updates.price)) ||
        Number(updates.price) < 0)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid price",
      });
    }

    if (updates.salePrice !== undefined && updates.salePrice !== null) {
      if (
  updates.price !== undefined ||
  updates.salePrice !== undefined
) {
  const current = await Product.findById(req.params.id);

  if (!current) {
    return res.status(404).json({
      success: false,
      message: "Product not found",
    });
  }

  const effectivePrice =
        updates.price !== undefined
        ? Number(updates.price)
        : current.price;

    const effectiveSalePrice =
        updates.salePrice !== undefined
        ? updates.salePrice
        : current.salePrice;

    if (
        effectiveSalePrice !== null &&
        effectiveSalePrice !== undefined &&
        (
        !Number.isFinite(Number(effectiveSalePrice)) ||
        Number(effectiveSalePrice) < 0 ||
        Number(effectiveSalePrice) >= effectivePrice
        )
    ) {
        return res.status(400).json({
        success: false,
        message: "Sale price must be lower than regular price",
        });
    }
    }
    }

    if (
      updates.stock !== undefined &&
      (!Number.isInteger(Number(updates.stock)) ||
        Number(updates.stock) < 0)
    ) {
      return res.status(400).json({
        success: false,
        message: "Stock must be a non-negative integer",
      });
    }

    if (updates.category) {
      const categoryExists = await Category.findOne({
        _id: updates.category,
        isActive: true,
      });

      if (!categoryExists) {
        return res.status(400).json({
          success: false,
          message: "Valid active category is required",
        });
      }
    }

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    ).populate("category", "name");

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Product updated successfully",
      product,
    });
  } catch (error) {
    next(error);
  }
};

// Delete product
const deleteProduct = async (req, res, next) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Product deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
