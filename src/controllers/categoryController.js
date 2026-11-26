
const Category = require("../models/Category");
const Product = require("../models/Product");

// Create category (Admin only)
const createCategory = async (req, res, next) => {
  try {
    const { name, description, parent } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Category name is required",
      });
    }

    if (parent) {
      const parentCategory = await Category.findById(parent);

      if (!parentCategory) {
        return res.status(404).json({
          success: false,
          message: "Parent category not found",
        });
      }
    }

    const category = await Category.create({
      name,
      description,
      parent: parent || null,
    });

    res.status(201).json({
      success: true,
      category,
    });
  } catch (error) {
    next(error);
  }
};

// Get all categories
const getCategories = async (req, res, next) => {
  try {
    const categories = await Category.find({ isActive: true })
      .sort({ name: 1 });

    res.status(200).json({
      success: true,
      count: categories.length,
      categories,
    });
  } catch (error) {
    next(error);
  }
};

// Get categories as a nested tree
const getCategoryTree = async (req, res, next) => {
  try {
    const categories = await Category.find({ isActive: true })
      .sort({ name: 1 })
      .lean();

    const categoryMap = new Map();

    categories.forEach((category) => {
      categoryMap.set(category._id.toString(), {
        ...category,
        children: [],
      });
    });

    const tree = [];

    categoryMap.forEach((category) => {
      const parentId = category.parent?.toString();

      if (parentId && categoryMap.has(parentId)) {
        categoryMap.get(parentId).children.push(category);
      } else {
        tree.push(category);
      }
    });

    res.status(200).json({
      success: true,
      categories: tree,
    });
  } catch (error) {
    next(error);
  }
};



// Update category (Admin only)
const updateCategory = async (req, res, next) => {
  try {
    const { name, description, parent, isActive } = req.body;

    const category = await Category.findById(req.params.id);

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    if (name !== undefined) {
      if (!name.trim()) {
        return res.status(400).json({
          success: false,
          message: "Category name cannot be empty",
        });
      }
      category.name = name;
    }

    if (description !== undefined) {
      category.description = description;
    }

    if (isActive !== undefined) {
      if (typeof isActive !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "isActive must be a boolean",
        });
      }
      category.isActive = isActive;
    }

    if (parent !== undefined) {
      if (parent === null || parent === "") {
        category.parent = null;
      } else {
        if (parent === category._id.toString()) {
          return res.status(400).json({
            success: false,
            message: "A category cannot be its own parent",
          });
        }

        const parentCategory = await Category.findById(parent);

        if (!parentCategory) {
          return res.status(404).json({
            success: false,
            message: "Parent category not found",
          });
        }

        // Prevent moving a category under one of its descendants
        let current = parentCategory;

        while (current) {
          if (current._id.equals(category._id)) {
            return res.status(400).json({
              success: false,
              message: "Circular category relationship is not allowed",
            });
          }

          if (!current.parent) break;

          current = await Category.findById(current.parent);
        }

        category.parent = parent;
      }
    }

    await category.save();

    res.status(200).json({
      success: true,
      message: "Category updated successfully",
      category,
    });
  } catch (error) {
    next(error);
  }
};

// Delete category (Admin only)
const deleteCategory = async (req, res, next) => {
  try {
    const category = await Category.findById(req.params.id);

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    const hasChildren = await Category.exists({
      parent: category._id,
    });

    if (hasChildren) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete a category that has child categories",
      });
    }

    const hasProducts = await Product.exists({
      category: category._id,
    });

    if (hasProducts) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete a category that contains products",
      });
    }

    await category.deleteOne();

    res.status(200).json({
      success: true,
      message: "Category deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};


module.exports = {
  createCategory,
  getCategories,
  getCategoryTree,
  updateCategory,
  deleteCategory,
};